/** Minimal VS Code API mock used by the unit tests. */

export class Uri {
    readonly fsPath: string;
    readonly scheme = 'file';
    readonly path: string;
    private constructor(p: string) { this.fsPath = p; this.path = p; }
    static file(p: string): Uri { return new Uri(p); }
    static parse(p: string): Uri { return new Uri(p.replace(/^file:\/\//, '')); }
    toString(): string { return `file://${this.fsPath}`; }
    with(_: unknown): Uri { return this; }
}

export class Position {
    constructor(public readonly line: number, public readonly character: number) {}
}
export class Range {
    constructor(
        public readonly startLine: number,
        public readonly startChar: number,
        public readonly endLine: number,
        public readonly endChar: number,
    ) {}
}
export class Selection extends Range {}
export class Location {
    constructor(public readonly uri: Uri, public readonly range: Range) {}
}

export class MarkdownString {
    value = '';
    isTrusted = false;
    supportThemeIcons = false;
    appendMarkdown(s: string) { this.value += s; return this; }
    appendCodeblock(s: string, _l?: string) { this.value += '\n```\n' + s + '\n```\n'; return this; }
}

export class Hover {
    constructor(public readonly contents: unknown, public readonly range?: Range) {}
}

export class CodeLens {
    constructor(public readonly range: Range, public command?: unknown) {}
}

export class CompletionItem {
    insertText?: unknown;
    detail?: string;
    documentation?: unknown;
    kind?: number;
    sortText?: string;
    filterText?: string;
    range?: Range;
    constructor(public label: string, kind?: number) { this.kind = kind; }
}

export enum CompletionItemKind {
    Method = 1, Function = 2, Snippet = 14, Property = 9, Class = 6,
}

export class Diagnostic {
    source?: string;
    code?: string;
    relatedInformation?: unknown;
    constructor(public range: Range, public message: string, public severity?: number) {}
}

export enum DiagnosticSeverity { Error = 0, Warning = 1, Information = 2, Hint = 3 }
export enum DecorationRangeBehavior { OpenOpen = 0, ClosedClosed = 1 }
export enum StatusBarAlignment { Left = 1, Right = 2 }
export enum ConfigurationTarget { Global = 1, Workspace = 2, WorkspaceFolder = 3 }
export enum TextEditorRevealType { Default = 0, InCenter = 1, InCenterIfOutsideViewport = 2, AtTop = 3 }

export const window = {
    activeTextEditor: undefined as unknown,
    visibleTextEditors: [] as unknown[],
    createOutputChannel: (_name: string) => ({
        appendLine: (_s: string) => {},
        append: (_s: string) => {},
        show: () => {},
        dispose: () => {},
    }),
    createTextEditorDecorationType: (_opts: unknown) => ({ dispose: () => {} }),
    createStatusBarItem: () => ({
        text: '', tooltip: '', command: undefined as unknown,
        show: () => {}, hide: () => {}, dispose: () => {},
    }),
    showInformationMessage: async (_m: string) => undefined,
    showQuickPick: async (_items: unknown[]) => undefined,
    onDidChangeActiveTextEditor: (_fn: unknown) => ({ dispose: () => {} }),
};

export const workspace = {
    workspaceFolders: undefined as unknown,
    getConfiguration: (_section?: string, _scope?: unknown) => ({
        get: <T>(_key: string, defaultValue?: T): T | undefined => defaultValue,
        update: async (_k: string, _v: unknown, _t?: unknown) => {},
    }),
    onDidChangeTextDocument: (_fn: unknown) => ({ dispose: () => {} }),
    onDidOpenTextDocument: (_fn: unknown) => ({ dispose: () => {} }),
    onDidCloseTextDocument: (_fn: unknown) => ({ dispose: () => {} }),
    onDidChangeWorkspaceFolders: (_fn: unknown) => ({ dispose: () => {} }),
    onDidChangeConfiguration: (_fn: unknown) => ({ dispose: () => {} }),
    findFiles: async (_g: string) => [],
    openTextDocument: async (_u: unknown) => ({ getText: () => '' }),
    createFileSystemWatcher: (_g: string) => ({
        onDidCreate: (_fn: unknown) => ({ dispose: () => {} }),
        onDidChange: (_fn: unknown) => ({ dispose: () => {} }),
        onDidDelete: (_fn: unknown) => ({ dispose: () => {} }),
        dispose: () => {},
    }),
};

export const languages = {
    registerHoverProvider: (_l: unknown, _p: unknown) => ({ dispose: () => {} }),
    registerCodeLensProvider: (_l: unknown, _p: unknown) => ({ dispose: () => {} }),
    registerInlayHintsProvider: (_l: unknown, _p: unknown) => ({ dispose: () => {} }),
    registerCompletionItemProvider: (_l: unknown, _p: unknown, ..._t: string[]) => ({ dispose: () => {} }),
    registerDefinitionProvider: (_l: unknown, _p: unknown) => ({ dispose: () => {} }),
    createDiagnosticCollection: (_n?: string) => ({
        set: (_u: unknown, _d: unknown) => {},
        delete: (_u: unknown) => {},
        clear: () => {},
        dispose: () => {},
    }),
};

export const commands = {
    registerCommand: (_id: string, _fn: unknown) => ({ dispose: () => {} }),
    executeCommand: async (_id: string, ..._args: unknown[]) => undefined,
};

export class EventEmitter<T> {
    private fns: Array<(v: T) => void> = [];
    event = (fn: (v: T) => void) => { this.fns.push(fn); return { dispose: () => {} }; };
    fire(v: T) { for (const f of this.fns) f(v); }
    dispose() {}
}

export default {
    Uri, Position, Range, Selection, Location, MarkdownString, Hover, CodeLens,
    CompletionItem, CompletionItemKind, Diagnostic, DiagnosticSeverity,
    DecorationRangeBehavior, StatusBarAlignment, ConfigurationTarget,
    TextEditorRevealType, window, workspace, languages, commands, EventEmitter,
};
