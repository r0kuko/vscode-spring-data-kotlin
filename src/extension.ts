import * as vscode from 'vscode';
import * as path from 'path';
import {
    Entity,
    FileAnalysis,
    MethodCategory,
    Repository,
    RepositoryMethod,
} from './entityModel';
import { analyzeFile } from './repositoryAnalyzer';
import { suggestQueryMethods } from './methodSuggester';

const KOTLIN_LANG = 'kotlin';
const DEBOUNCE_MS = 90;

interface DocCache {
    version: number;
    analysis: FileAnalysis;
}
const cache = new Map<string, DocCache>();

/** Workspace-wide entity index, populated by `scanWorkspace`. */
const entityIndex = new Map<string, Entity>(); // simple name -> entity

let diagnostics: vscode.DiagnosticCollection;
let output: vscode.OutputChannel;

type GutterId =
    | 'find-instance' | 'find-collection' | 'count' | 'delete'
    | 'save' | 'update' | 'projection' | 'modifying'
    | 'queryMethod' | 'custom' | 'repository';

const gutterDecorations = new Map<GutterId, vscode.TextEditorDecorationType>();

const GUTTER_FILES: Record<GutterId, { light: string; dark: string }> = {
    'find-instance':   { light: 'jpa/findInstance.svg',           dark: 'jpa/findInstance_dark.svg' },
    'find-collection': { light: 'jpa/findCollection.svg',         dark: 'jpa/findCollection_dark.svg' },
    'count':           { light: 'jpa/count.svg',                  dark: 'jpa/count_dark.svg' },
    'delete':          { light: 'jpa/delete.svg',                 dark: 'jpa/delete_dark.svg' },
    'save':            { light: 'jpa/save.svg',                   dark: 'jpa/save_dark.svg' },
    'update':          { light: 'jpa/update.svg',                 dark: 'jpa/update_dark.svg' },
    'projection':      { light: 'jpa/projection.svg',             dark: 'jpa/projection_dark.svg' },
    'modifying':       { light: 'jpa/modifyingRepositoryMethod.svg', dark: 'jpa/modifyingRepositoryMethod_dark.svg' },
    'queryMethod':     { light: 'jpa/queryMethod.svg',            dark: 'jpa/queryMethod_dark.svg' },
    'custom':          { light: 'jpa/customRepositoryMethod.svg', dark: 'jpa/customRepositoryMethod_dark.svg' },
    'repository':      { light: 'jpa/repository.svg',             dark: 'jpa/repository_dark.svg' },
};

export async function activate(context: vscode.ExtensionContext): Promise<void> {
    output = vscode.window.createOutputChannel('Spring Data Kotlin');
    context.subscriptions.push(output);

    diagnostics = vscode.languages.createDiagnosticCollection('springDataKotlin');
    context.subscriptions.push(diagnostics);

    for (const id of Object.keys(GUTTER_FILES) as GutterId[]) {
        const files = GUTTER_FILES[id];
        const dec = vscode.window.createTextEditorDecorationType({
            gutterIconSize: 'contain',
            light: { gutterIconPath: vscode.Uri.file(path.join(context.extensionPath, 'images', files.light)) },
            dark: { gutterIconPath: vscode.Uri.file(path.join(context.extensionPath, 'images', files.dark)) },
        });
        gutterDecorations.set(id, dec);
        context.subscriptions.push(dec);
    }

    await scanWorkspace();

    const watcher = vscode.workspace.createFileSystemWatcher('**/*.kt');
    context.subscriptions.push(watcher);
    const onChange = (uri: vscode.Uri) => { void rescanFile(uri); };
    watcher.onDidCreate(onChange);
    watcher.onDidChange(onChange);
    watcher.onDidDelete(uri => {
        cache.delete(uri.toString());
        // Rebuild entity index lazily so we don't keep stale entries forever.
        for (const [name, ent] of entityIndex) {
            if (ent.file === uri.fsPath) entityIndex.delete(name);
        }
    });

    context.subscriptions.push(
        vscode.workspace.onDidChangeTextDocument(e => {
            if (e.document.languageId === KOTLIN_LANG) scheduleRefresh(e.document);
        }),
        vscode.workspace.onDidOpenTextDocument(doc => {
            if (doc.languageId === KOTLIN_LANG) refreshDocument(doc);
        }),
        vscode.workspace.onDidCloseTextDocument(doc => {
            cache.delete(doc.uri.toString());
            diagnostics.delete(doc.uri);
        }),
        vscode.workspace.onDidChangeConfiguration(e => {
            if (e.affectsConfiguration('springDataKotlin')) {
                cache.clear();
                for (const editor of vscode.window.visibleTextEditors) refreshDocument(editor.document);
            }
        }),
        vscode.window.onDidChangeActiveTextEditor(editor => {
            if (editor && editor.document.languageId === KOTLIN_LANG) refreshDocument(editor.document);
        }),
    );

    context.subscriptions.push(
        vscode.languages.registerHoverProvider(KOTLIN_LANG, new SpringDataHoverProvider()),
        vscode.languages.registerCodeLensProvider(KOTLIN_LANG, new SpringDataCodeLensProvider()),
        vscode.languages.registerCompletionItemProvider(
            KOTLIN_LANG,
            new SpringDataCompletionProvider(),
            ...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''),
        ),
        vscode.languages.registerDefinitionProvider(KOTLIN_LANG, new SpringDataDefinitionProvider()),
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('springDataKotlin.refresh', async () => {
            cache.clear();
            entityIndex.clear();
            await scanWorkspace();
            for (const editor of vscode.window.visibleTextEditors) refreshDocument(editor.document);
            output.appendLine('Workspace re-analyzed.');
        }),
        vscode.commands.registerCommand('springDataKotlin.toggleGutterIcons', async () => {
            const cfg = vscode.workspace.getConfiguration('springDataKotlin');
            const next = !cfg.get<boolean>('gutterIcons.enabled', true);
            await cfg.update('gutterIcons.enabled', next, vscode.ConfigurationTarget.Workspace);
            for (const editor of vscode.window.visibleTextEditors) refreshDocument(editor.document);
        }),
        vscode.commands.registerCommand('springDataKotlin.gotoEntity', async (entityName?: string) => {
            const target = entityName ?? (await pickEntity());
            if (!target) return;
            const entity = entityIndex.get(target);
            if (!entity) {
                void vscode.window.showInformationMessage(`No entity '${target}' found in the workspace.`);
                return;
            }
            const uri = vscode.Uri.file(entity.file);
            const doc = await vscode.workspace.openTextDocument(uri);
            const editor = await vscode.window.showTextDocument(doc);
            const pos = new vscode.Position(entity.declarationLine, entity.declarationChar);
            editor.selection = new vscode.Selection(pos, pos);
            editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
        }),
    );

    if (vscode.window.activeTextEditor?.document.languageId === KOTLIN_LANG) {
        refreshDocument(vscode.window.activeTextEditor.document);
    }
}

export function deactivate(): void {
    if (debounceHandle) clearTimeout(debounceHandle);
}

let debounceHandle: NodeJS.Timeout | undefined;
let pendingDoc: vscode.TextDocument | undefined;

function scheduleRefresh(doc: vscode.TextDocument): void {
    pendingDoc = doc;
    if (debounceHandle) clearTimeout(debounceHandle);
    debounceHandle = setTimeout(() => {
        debounceHandle = undefined;
        if (pendingDoc) refreshDocument(pendingDoc);
    }, DEBOUNCE_MS);
}

function refreshDocument(doc: vscode.TextDocument): void {
    const analysis = getOrComputeAnalysis(doc);
    indexEntities(analysis);
    publishDiagnostics(doc, analysis);
    applyGutterDecorations(doc, analysis);
}

function getOrComputeAnalysis(doc: vscode.TextDocument): FileAnalysis {
    const key = doc.uri.toString();
    const hit = cache.get(key);
    if (hit && hit.version === doc.version) return hit.analysis;
    const cfg = vscode.workspace.getConfiguration('springDataKotlin');
    const analysis = analyzeFile(doc.getText(), doc.uri.fsPath, name => entityIndex.get(name), {
        extraQuerySubjects: cfg.get<string[]>('extraQuerySubjects') ?? [],
    });
    cache.set(key, { version: doc.version, analysis });
    return analysis;
}

function indexEntities(analysis: FileAnalysis): void {
    for (const e of analysis.entities) entityIndex.set(e.name, e);
}

async function scanWorkspace(): Promise<void> {
    if (!vscode.workspace.workspaceFolders) return;
    const files = await vscode.workspace.findFiles('**/*.kt', '**/{build,out,node_modules,.gradle,.idea}/**', 5000);
    // Two-pass: first index all entities, then re-analyze files that contain
    // repositories so their entity references resolve.
    for (const file of files) {
        try {
            const doc = await vscode.workspace.openTextDocument(file);
            const analysis = getOrComputeAnalysis(doc);
            indexEntities(analysis);
        } catch {
            /* ignore unreadable files */
        }
    }
    for (const file of files) {
        try {
            const doc = await vscode.workspace.openTextDocument(file);
            cache.delete(doc.uri.toString());
            const analysis = getOrComputeAnalysis(doc);
            publishDiagnostics(doc, analysis);
        } catch {
            /* ignore */
        }
    }
}

async function rescanFile(uri: vscode.Uri): Promise<void> {
    try {
        const doc = await vscode.workspace.openTextDocument(uri);
        cache.delete(doc.uri.toString());
        const analysis = getOrComputeAnalysis(doc);
        indexEntities(analysis);
        publishDiagnostics(doc, analysis);
    } catch {
        /* ignore */
    }
}

function publishDiagnostics(doc: vscode.TextDocument, analysis: FileAnalysis): void {
    const cfg = vscode.workspace.getConfiguration('springDataKotlin');
    if (!cfg.get<boolean>('diagnostics.enabled', true)) {
        diagnostics.delete(doc.uri);
        return;
    }
    const items: vscode.Diagnostic[] = [];
    for (const repo of analysis.repositories) {
        for (const m of repo.methods) {
            for (const p of m.problems) {
                const startCol = m.nameStart + p.nameStart;
                const endCol = m.nameStart + p.nameEnd;
                const range = new vscode.Range(m.line, startCol, m.line, endCol);
                const sev = p.severity === 'error'
                    ? vscode.DiagnosticSeverity.Error
                    : p.severity === 'warning'
                        ? vscode.DiagnosticSeverity.Warning
                        : vscode.DiagnosticSeverity.Information;
                const d = new vscode.Diagnostic(range, p.message, sev);
                d.source = 'spring-data';
                d.code = p.code;
                items.push(d);
            }
        }
    }
    diagnostics.set(doc.uri, items);
}

function applyGutterDecorations(doc: vscode.TextDocument, analysis: FileAnalysis): void {
    const cfg = vscode.workspace.getConfiguration('springDataKotlin');
    const enabled = cfg.get<boolean>('gutterIcons.enabled', true);
    const editors = vscode.window.visibleTextEditors.filter(e => e.document === doc);
    if (editors.length === 0) return;
    const buckets = new Map<GutterId, vscode.DecorationOptions[]>();
    for (const id of gutterDecorations.keys()) buckets.set(id, []);

    if (enabled) {
        for (const repo of analysis.repositories) {
            const range = new vscode.Range(repo.declarationLine, repo.declarationChar, repo.declarationLine, repo.declarationChar + repo.name.length);
            buckets.get('repository')!.push({ range, hoverMessage: repositoryHover(repo) });
            for (const m of repo.methods) {
                const id = methodCategoryToGutter(m.category);
                const r = new vscode.Range(m.line, m.nameStart, m.line, m.nameEnd);
                buckets.get(id)!.push({ range: r, hoverMessage: methodHover(repo, m) });
            }
        }
    }

    for (const [id, dec] of gutterDecorations) {
        for (const editor of editors) editor.setDecorations(dec, buckets.get(id) ?? []);
    }
}

function methodCategoryToGutter(c: MethodCategory): GutterId {
    return c as GutterId;
}

function repositoryHover(repo: Repository): vscode.MarkdownString {
    const md = new vscode.MarkdownString();
    md.isTrusted = false;
    md.appendMarkdown(`**Spring Data repository** — \`${repo.name}\`\n\n`);
    md.appendMarkdown(`Base: \`${repo.baseInterface}<${repo.entityName}, ${repo.idTypeName}>\``);
    return md;
}

function methodHover(repo: Repository, m: RepositoryMethod): vscode.MarkdownString {
    const md = new vscode.MarkdownString();
    md.isTrusted = false;
    md.appendMarkdown(`**${prettyCategory(m.category)}** — \`${m.name}\` on \`${repo.entityName}\`\n\n`);
    if (m.parsed) {
        const parts = m.parsed.parts.map(p => {
            const conn = p.connector ? ` ${p.connector} ` : '';
            const target = p.resolvedPath ?? `?${p.rawProperty}`;
            return `${conn}${target} ${p.operator}`;
        }).join('');
        md.appendCodeblock(`${m.parsed.subject}${m.parsed.distinct ? ' Distinct' : ''}${m.parsed.limit ? ' Top'+m.parsed.limit : ''} By ${parts}`.trim(), 'text');
        if (m.parsed.orderBy.length) {
            md.appendMarkdown(`\nOrdered by: ${m.parsed.orderBy.map(o => `${o.property} ${o.direction}`).join(', ')}`);
        }
    } else if (m.hasQueryAnnotation) {
        md.appendMarkdown('Method is backed by `@Query`.');
    } else {
        md.appendMarkdown('Custom repository method.');
    }
    return md;
}

function prettyCategory(c: MethodCategory): string {
    switch (c) {
        case 'find-instance': return 'Find single';
        case 'find-collection': return 'Find collection';
        case 'count': return 'Count';
        case 'delete': return 'Delete';
        case 'save': return 'Save';
        case 'update': return 'Update';
        case 'projection': return 'Projection';
        case 'modifying': return 'Modifying';
        case 'queryMethod': return '@Query method';
        case 'custom': return 'Custom method';
    }
}

async function pickEntity(): Promise<string | undefined> {
    const items = Array.from(entityIndex.keys()).sort();
    if (items.length === 0) return undefined;
    return vscode.window.showQuickPick(items, { placeHolder: 'Select an entity' });
}

// ─────────────────────────────────────────────────────────────────────────────
// Providers
// ─────────────────────────────────────────────────────────────────────────────

class SpringDataHoverProvider implements vscode.HoverProvider {
    provideHover(doc: vscode.TextDocument, pos: vscode.Position): vscode.ProviderResult<vscode.Hover> {
        const analysis = getOrComputeAnalysis(doc);
        for (const repo of analysis.repositories) {
            if (repo.declarationLine === pos.line &&
                pos.character >= repo.declarationChar &&
                pos.character <= repo.declarationChar + repo.name.length) {
                return new vscode.Hover(repositoryHover(repo));
            }
            for (const m of repo.methods) {
                if (m.line === pos.line && pos.character >= m.nameStart && pos.character <= m.nameEnd) {
                    return new vscode.Hover(methodHover(repo, m));
                }
            }
        }
        return undefined;
    }
}

class SpringDataCodeLensProvider implements vscode.CodeLensProvider {
    provideCodeLenses(doc: vscode.TextDocument): vscode.ProviderResult<vscode.CodeLens[]> {
        const cfg = vscode.workspace.getConfiguration('springDataKotlin');
        if (!cfg.get<boolean>('codeLens.enabled', true)) return [];
        const analysis = getOrComputeAnalysis(doc);
        const out: vscode.CodeLens[] = [];
        for (const repo of analysis.repositories) {
            const range = new vscode.Range(repo.declarationLine, 0, repo.declarationLine, 0);
            const errors = repo.methods.reduce((n, m) => n + m.problems.filter(p => p.severity === 'error').length, 0);
            const title = errors > 0
                ? `$(warning) ${repo.name} → ${repo.entityName}  (${errors} problem${errors === 1 ? '' : 's'})`
                : `$(symbol-interface) ${repo.name} → ${repo.entityName}`;
            out.push(new vscode.CodeLens(range, {
                command: 'springDataKotlin.gotoEntity',
                title,
                arguments: [repo.entityName],
            }));
        }
        return out;
    }
}

class SpringDataCompletionProvider implements vscode.CompletionItemProvider {
    provideCompletionItems(
        doc: vscode.TextDocument,
        pos: vscode.Position,
    ): vscode.ProviderResult<vscode.CompletionItem[]> {
        const cfg = vscode.workspace.getConfiguration('springDataKotlin');
        if (!cfg.get<boolean>('completion.enabled', true)) return [];
        const analysis = getOrComputeAnalysis(doc);
        const repo = findContainingRepository(analysis, pos.line);
        if (!repo) return [];
        const entity = entityIndex.get(repo.entityName);
        if (!entity) return [];
        const linePrefix = doc.lineAt(pos.line).text.slice(0, pos.character);
        const tokenMatch = /([A-Za-z]\w*)$/.exec(linePrefix);
        const typed = tokenMatch ? tokenMatch[1] : '';
        const suggestions = suggestQueryMethods(entity, typed);
        return suggestions.map(s => {
            const item = new vscode.CompletionItem(s.label, vscode.CompletionItemKind.Method);
            item.detail = s.detail;
            item.insertText = s.insertText;
            item.sortText = s.sortText;
            item.filterText = s.label;
            return item;
        });
    }
}

class SpringDataDefinitionProvider implements vscode.DefinitionProvider {
    provideDefinition(doc: vscode.TextDocument, pos: vscode.Position):
        vscode.ProviderResult<vscode.Location | vscode.Location[]> {
        const analysis = getOrComputeAnalysis(doc);
        for (const repo of analysis.repositories) {
            if (repo.declarationLine === pos.line) {
                const entity = entityIndex.get(repo.entityName);
                if (!entity) return undefined;
                const range = new vscode.Range(entity.declarationLine, entity.declarationChar, entity.declarationLine, entity.declarationChar + entity.name.length);
                return new vscode.Location(vscode.Uri.file(entity.file), range);
            }
            for (const m of repo.methods) {
                if (m.line === pos.line && pos.character >= m.nameStart && pos.character <= m.nameEnd) {
                    if (!m.parsed) return undefined;
                    const entity = entityIndex.get(repo.entityName);
                    if (!entity) return undefined;
                    // Jump to the first resolved property of this method.
                    const part = m.parsed.parts.find(p => p.resolvedPath);
                    if (!part) return undefined;
                    const headName = part.resolvedPath!.split('.')[0];
                    const prop = entity.properties.find(pp => pp.name === headName);
                    if (!prop) return undefined;
                    const range = new vscode.Range(prop.line, prop.character, prop.line, prop.character + prop.name.length);
                    return new vscode.Location(vscode.Uri.file(entity.file), range);
                }
            }
        }
        return undefined;
    }
}

function findContainingRepository(analysis: FileAnalysis, line: number): Repository | undefined {
    let best: Repository | undefined;
    for (const repo of analysis.repositories) {
        if (line >= repo.declarationLine) {
            if (!best || repo.declarationLine > best.declarationLine) best = repo;
        }
    }
    return best;
}
