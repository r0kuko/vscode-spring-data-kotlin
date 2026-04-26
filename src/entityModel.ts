/**
 * Pure-data types describing JPA / Spring Data entities and repositories
 * extracted from a Kotlin source tree. Consumed by `queryMethodParser` and
 * `repositoryAnalyzer`. Must remain `vscode`-free so unit tests stay trivial.
 */

/** A single field/column on an `@Entity` class. */
export interface EntityProperty {
    /** Kotlin property name (e.g. `firstName`). */
    name: string;
    /** Best-effort Kotlin type as written (e.g. `String`, `Long?`, `List<Tag>`). */
    type: string;
    /** True if the property bears `@Id` (or `@EmbeddedId`). */
    isId: boolean;
    /** True if the property bears `@Transient`. */
    isTransient: boolean;
    /** True if the type looks like a `Collection<…>` / `List<…>` / `Set<…>`. */
    isCollection: boolean;
    /** The associated column name from `@Column(name=…)`, if specified. */
    columnName?: string;
    /** 0-based line on which the property is declared. */
    line: number;
    /** 0-based character offset of the property name. */
    character: number;
}

/** A `@Entity` (or `@MappedSuperclass` / `@Embeddable`) class. */
export interface Entity {
    /** Simple class name, e.g. `User`. */
    name: string;
    /** Fully-qualified name (`com.acme.User`) when the file declares a `package`. */
    qualifiedName: string;
    /** Absolute path of the file in which the entity is declared. */
    file: string;
    /** 0-based line of the `class` keyword. */
    declarationLine: number;
    /** 0-based character of the class name on `declarationLine`. */
    declarationChar: number;
    /** All persistent + transient properties (constructor + body, in source order). */
    properties: EntityProperty[];
    /** Optional `@Table(name=…)` value. */
    tableName?: string;
}

/** Subject of a derived query (find/read/get/query/search/stream/exists/count/delete/remove). */
export type QuerySubject =
    | 'find'
    | 'exists'
    | 'count'
    | 'delete';

/** Operator that can appear at the tail of a property segment. */
export type QueryOperator =
    | 'Is'
    | 'Equals'
    | 'Between'
    | 'LessThan'
    | 'LessThanEqual'
    | 'GreaterThan'
    | 'GreaterThanEqual'
    | 'After'
    | 'Before'
    | 'IsNull'
    | 'IsNotNull'
    | 'Like'
    | 'NotLike'
    | 'StartingWith'
    | 'EndingWith'
    | 'Containing'
    | 'NotContaining'
    | 'Not'
    | 'In'
    | 'NotIn'
    | 'True'
    | 'False'
    | 'Empty'
    | 'NotEmpty'
    | 'Regex'
    | 'Near'
    | 'Within';

/** One condition in the criteria list, joined to its predecessor by `And` / `Or`. */
export interface QueryMethodPart {
    /** The raw `PropertyName` substring as it appeared in the method name. */
    rawProperty: string;
    /**
     * Resolved property path on the owning entity, e.g. `firstName` or
     * `address.zipCode`. `undefined` if no matching property could be found.
     */
    resolvedPath?: string;
    operator: QueryOperator;
    ignoreCase: boolean;
    /** `'And'`, `'Or'`, or `undefined` for the very first part. */
    connector?: 'And' | 'Or';
}

/** Diagnostics attached to a query method. */
export interface QueryProblem {
    severity: 'error' | 'warning' | 'info';
    code:
        | 'unknownProperty'
        | 'invalidStructure'
        | 'missingBy'
        | 'unknownSubject'
        | 'emptyCriteria';
    message: string;
    /**
     * 0-based char offset within the *method name* string at which the
     * problem starts. Callers translate that to a document range using the
     * known position of the method name in source.
     */
    nameStart: number;
    nameEnd: number;
}

/** A single repository method (declared in an interface body). */
export interface RepositoryMethod {
    name: string;
    /** Kotlin return type as written (e.g. `User?`, `List<User>`). */
    returnType?: string;
    /** Full parameter list as written (without the surrounding parens). */
    parameters: string;
    /** Whether the method bears `@Query`. */
    hasQueryAnnotation: boolean;
    /** Whether the method bears `@Modifying`. */
    isModifying: boolean;
    /** Whether the method bears `@Transactional`. */
    isTransactional: boolean;
    /** Whether the method bears `@Procedure`. */
    isProcedure: boolean;
    /** 0-based line of the `fun` keyword. */
    line: number;
    /** 0-based char offset of the method name on `line`. */
    nameStart: number;
    /** 0-based char offset just past the method name. */
    nameEnd: number;
    /** Parsed query DSL. Absent for `@Query`-annotated or non-derivable methods. */
    parsed?: ParsedQueryMethod;
    /** Diagnostics produced by parsing/validation. */
    problems: QueryProblem[];
    /** Best-effort method category for gutter icon selection. */
    category: MethodCategory;
}

export type MethodCategory =
    | 'find-instance'
    | 'find-collection'
    | 'count'
    | 'delete'
    | 'save'
    | 'update'
    | 'projection'
    | 'modifying'
    | 'queryMethod'
    | 'custom';

export interface ParsedQueryMethod {
    subject: QuerySubject;
    distinct: boolean;
    /** `Top` / `First<n>` numeric value, when present. */
    limit?: number;
    /** Substring after the prefix (subject + Distinct/Top/First<N>) and before `By`. */
    projection?: string;
    parts: QueryMethodPart[];
    /** Trailing `OrderByX[Asc|Desc]` list. */
    orderBy: OrderByClause[];
}

export interface OrderByClause {
    property: string;
    direction: 'Asc' | 'Desc';
}

/** A Spring Data repository interface. */
export interface Repository {
    /** Simple interface name, e.g. `UserRepository`. */
    name: string;
    qualifiedName: string;
    file: string;
    /** 0-based line of the `interface` keyword. */
    declarationLine: number;
    /** 0-based char offset of the interface name on `declarationLine`. */
    declarationChar: number;
    /** Simple name of the entity type parameter, e.g. `User`. */
    entityName: string;
    /** Simple name of the ID type parameter, e.g. `Long`. */
    idTypeName: string;
    /** Which repository base interface is being extended. */
    baseInterface: RepositoryBase;
    /** All declared repository methods. */
    methods: RepositoryMethod[];
}

export type RepositoryBase =
    | 'JpaRepository'
    | 'CrudRepository'
    | 'PagingAndSortingRepository'
    | 'ReactiveCrudRepository'
    | 'ReactiveSortingRepository'
    | 'CoroutineCrudRepository'
    | 'CoroutineSortingRepository'
    | 'MongoRepository'
    | 'R2dbcRepository'
    | 'Repository';

/** Output of a single-file scan. */
export interface FileAnalysis {
    file: string;
    entities: Entity[];
    repositories: Repository[];
}
