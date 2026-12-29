import { getDateTimePattern, getInputStep, getInputType, getJavaClassName } from "./dataTypes"

// 데이터베이스 컬럼의 정보를 담는 인터페이스
export interface Column {
	ccName: string // camelCase name
	columnName: string // original column name
	isPrimaryKey: boolean
	pcName: string // PascalCase name
	dataType: string // SQL data type
	javaType: string // Java type
	comment: string // column comment (DDL COMMENT 절에서 추출, 없으면 columnName)
	inputType: string // 등록/수정 화면 입력란 종류: text | number | boolean | date | datetime-local | time
	inputStep: string // 숫자 입력란의 step (정수 "1", 소수 "any", 숫자가 아니면 빈 문자열)
	dateTimePattern: string // @DateTimeFormat 패턴 (날짜·시간 타입이 아니면 빈 문자열)
	isNotNull: boolean // NOT NULL 제약 여부 (PRIMARY KEY 포함)
	hasDefault: boolean // 값을 비워도 DB 가 채우는 컬럼 여부 (DEFAULT · AUTO_INCREMENT · IDENTITY · SERIAL)
}

export interface ParsedDDL {
	tableName: string
	dbTableName: string // 실제 DB 테이블명 (DDL 원본 테이블명, Java 클래스명 변환 전)
	tableComment: string // table comment (DDL COMMENT 절에서 추출, 없으면 tableName)
	attributes: Column[]
	pkAttributes: Column[]
}

export interface CreateTableStatement {
	tableName: string
	body: string
	statement: string
}

// 인용부호 해석 방식
// backslash: MySQL 계열(백슬래시 이스케이프) · doubled: 표준 SQL(중복 인용부호만) · none: 인용부호 무시
type QuoteMode = "backslash" | "doubled" | "none"

interface QuoteMask {
	quoted: boolean[] // 각 문자가 인용부호(', ", `) 안인지 여부(여닫는 인용부호 자체 포함)
	balanced: boolean // 스캔이 끝났을 때 모든 인용부호가 닫혔는지 여부
	spansLines: boolean // 문자열 리터럴이 줄바꿈을 넘겼는지 여부(해석이 어긋났다는 신호)
}

// snake_case를 camelCase로 변환하는 함수
function convertToCamelCase(str: string): string {
	// 언더스코어 뒤의 영문/숫자를 모두 처리한다. 숫자만 오는 경우(addr_1 등)에도
	// 언더스코어를 제거해 addr1처럼 일관된 camelCase 식별자를 생성한다.
	return str.toLowerCase().replace(/_([a-z0-9])/g, (match, ch) => ch.toUpperCase())
}

// camelCase를 PascalCase로 변환하는 함수
function convertCamelcaseToPascalcase(name: string): string {
	if (!name) {
		return name
	}
	return name.charAt(0).toUpperCase() + name.slice(1)
}

function escapeRegExp(str: string): string {
	return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function decodeSqlComment(comment: string): string {
	return comment.replace(/''/g, "'")
}

// 인용부호 안에 있는 문자 위치를 표시한 마스크를 만든다.
// 단일·이중 인용부호와 백틱 식별자를 각각 추적해 문자열 안의 콤마·괄호·세미콜론을 구조 문자로 오인하지 않게 한다.
function buildQuoteMask(sql: string, mode: QuoteMode): QuoteMask {
	const quoted = Array<boolean>(sql.length).fill(false)

	if (mode === "none") {
		return { quoted, balanced: true, spansLines: false }
	}

	let openQuote: string | undefined
	let spansLines = false

	for (let index = 0; index < sql.length; index += 1) {
		const char = sql[index]

		if (!openQuote) {
			if (char === "'" || char === '"' || char === "`") {
				openQuote = char
				quoted[index] = true
			}
			continue
		}

		quoted[index] = true

		if (char === "\n" || char === "\r") {
			spansLines = true
		}

		if (char === openQuote) {
			if (sql[index + 1] === openQuote) {
				quoted[index + 1] = true
				index += 1
			} else {
				openQuote = undefined
			}
		} else if (mode === "backslash" && openQuote !== "`" && char === "\\" && index + 1 < sql.length) {
			quoted[index + 1] = true
			index += 1
		}
	}

	return { quoted, balanced: openQuote === undefined, spansLines }
}

// 인용부호가 모두 닫히고 문자열이 줄바꿈을 넘지 않는 첫 해석을 고른다.
// MySQL 백슬래시 이스케이프를 먼저 시도하고, 어긋나면 표준 SQL의 중복 인용부호 해석을 시도한다.
// 줄바꿈을 넘긴 문자열은 인용부호 해석이 어긋났다는 신호다(DDL의 문자열 리터럴은 한 줄에 담긴다).
function resolveQuoteMask(sql: string): QuoteMask {
	for (const mode of ["backslash", "doubled"] as const) {
		const mask = buildQuoteMask(sql, mode)
		if (mask.balanced && !mask.spansLines) {
			return mask
		}
	}

	// 둘 다 실패하면 인용부호를 무시해 기존 base 동작 이하로 떨어지지 않게 한다.
	return buildQuoteMask(sql, "none")
}

function extractStatementOptions(ddl: string, startIndex: number): string {
	const mask = resolveQuoteMask(ddl)

	for (let index = startIndex; index < ddl.length; index += 1) {
		if (ddl[index] === ";" && !mask.quoted[index]) {
			return ddl.slice(startIndex, index)
		}
	}

	return ddl.slice(startIndex)
}

function splitTopLevelCommas(body: string, mask: QuoteMask): { definitions: string[]; closed: boolean } {
	const definitions: string[] = []
	let depth = 0
	let startIndex = 0

	for (let index = 0; index < body.length; index += 1) {
		const char = body[index]

		if (mask.quoted[index]) {
			continue
		}

		if (char === "(") {
			depth += 1
		} else if (char === ")" && depth > 0) {
			depth -= 1
		} else if (char === "," && depth === 0) {
			const definition = body.slice(startIndex, index).trim()
			if (definition) {
				definitions.push(definition)
			}
			startIndex = index + 1
		}
	}

	const definition = body.slice(startIndex).trim()
	if (definition) {
		definitions.push(definition)
	}

	return { definitions, closed: depth === 0 }
}

// CREATE TABLE 본문을 컬럼 정의 단위로 분리하는 함수
// 문자열 리터럴('' 이스케이프 포함)과 괄호 depth를 인식해 최상위 콤마에서만 분리한다.
// COMMENT '사용자 ID, 기본키'처럼 주석에 콤마가 있어도 컬럼 정의가 쪼개지지 않는다.
export function splitColumnDefinitions(body: string): string[] {
	const resolved = splitTopLevelCommas(body, resolveQuoteMask(body))
	if (resolved.closed) {
		return resolved.definitions
	}

	// depth가 닫히지 않으면 인용부호를 무시해 기존 base 동작 이하로 떨어지지 않게 한다.
	return splitTopLevelCommas(body, buildQuoteMask(body, "none")).definitions
}

function findStatementBodyEnd(ddl: string, bodyStart: number, mask: QuoteMask): number | undefined {
	let depth = 1

	for (let index = bodyStart; index < ddl.length; index += 1) {
		const char = ddl[index]

		if (mask.quoted[index]) {
			continue
		}

		if (char === "(") {
			depth += 1
		} else if (char === ")") {
			depth -= 1
			if (depth === 0) {
				return index
			}
		}
	}

	return undefined
}

// 본문이 문장 경계를 넘어 삼켰는지 검사한다(인용부호 해석이 어긋났다는 신호).
// 정상적인 컬럼 정의 블록에는 인용부호 밖 세미콜론이나 또 다른 CREATE TABLE이 나타나지 않는다.
function swallowsAnotherStatement(sql: string, bodyStart: number, bodyEnd: number, mask: QuoteMask): boolean {
	for (let index = bodyStart; index < bodyEnd; index += 1) {
		if (sql[index] === ";" && !mask.quoted[index]) {
			return true
		}
	}

	const statementStartRegex = /CREATE\s+TABLE\s/gi
	const body = sql.slice(bodyStart, bodyEnd)
	let match: RegExpExecArray | null

	while ((match = statementStartRegex.exec(body)) !== null) {
		if (!mask.quoted[bodyStart + match.index]) {
			return true
		}
	}

	return false
}

export function extractCreateTableStatements(sql: string): CreateTableStatement[] {
	const statements: CreateTableStatement[] = []
	const createTableRegex = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"]?(\w+)[`"]?\s*\(/gi
	const resolvedMask = resolveQuoteMask(sql)
	let fallbackMask: QuoteMask | undefined
	let match: RegExpExecArray | null

	while ((match = createTableRegex.exec(sql)) !== null) {
		const bodyStart = createTableRegex.lastIndex
		const findFallbackBodyEnd = (): number | undefined => {
			fallbackMask ??= buildQuoteMask(sql, "none")
			return findStatementBodyEnd(sql, bodyStart, fallbackMask)
		}
		let bodyEnd = findStatementBodyEnd(sql, bodyStart, resolvedMask) ?? findFallbackBodyEnd()

		if (bodyEnd !== undefined && swallowsAnotherStatement(sql, bodyStart, bodyEnd, resolvedMask)) {
			bodyEnd = findFallbackBodyEnd() ?? bodyEnd
		}

		if (bodyEnd === undefined) {
			// 닫는 괄호를 찾지 못한 문장은 건너뛴다. 다음 CREATE TABLE을 본문 시작 이후에서 찾도록 lastIndex를 명시한다.
			createTableRegex.lastIndex = bodyStart
			continue
		}

		statements.push({
			tableName: match[1],
			body: sql.slice(bodyStart, bodyEnd),
			statement: sql.slice(match.index, bodyEnd + 1),
		})
		createTableRegex.lastIndex = bodyEnd + 1
	}

	return statements
}

// 컬럼 정의에서 제외할 항목 검사 함수
function isValidColumnDefinition(column: string): boolean {
	// key_name 같은 식별자와 KEY idx_name (...), KEY(...) 같은 인덱스 정의를 구분한다.
	const constraint = /^(?:KEY|(?:UNIQUE|FOREIGN|PRIMARY)\s+KEY|CONSTRAINT|COMMENT\s+ON)(?=\s|\(|$)/i
	return column.length > 0 && !constraint.test(column)
}

// 컬럼 주석이나 DEFAULT 문자열 속 PRIMARY KEY (...)는 테이블 제약이 아니다.
export function tablePrimaryKeyColumns(definitions: string[]): string[] {
	for (const definition of definitions) {
		const match = /^(?:CONSTRAINT\s+(?:(?:"[^"]+"|`[^`]+`|\S+)\s+)?)?PRIMARY\s+KEY\s*\(([^)]+)\)/i.exec(definition)
		if (match) {
			return match[1].split(",").map((key) => key.trim().replace(/\s+(?:ASC|DESC)$/i, ""))
		}
	}
	return []
}

// SQL에 쓸 컬럼명은 그대로 두고 비교할 때만 표기를 맞춘다. 큰따옴표 식별자는 대소문자를 보존한다.
export function isPrimaryKeyColumn(identifier: string, keys: string[], constraintText: string): boolean {
	if (!keys.length) {
		return /\bPRIMARY\s+KEY\b/i.test(constraintText)
	}

	const name = identifier.replace(/^[`"']|[`"']$/g, "")
	return keys.some((key) => {
		const target = key.replace(/^[`"']|[`"']$/g, "")
		if (identifier.startsWith('"') || key.startsWith('"')) {
			return name === target
		}
		return name.toLowerCase() === target.toLowerCase()
	})
}

// DDL 파싱 함수
export function parseDDL(ddl: string): ParsedDDL {
	// 인용부호 해석이 줄 경계를 어긋남 신호로 쓰므로 공백 정규화는 문장 추출 이후에 한다.
	const normalizedDdl = ddl.replace(/\s+/g, " ").trim()
	const createTableStatement = extractCreateTableStatements(ddl)[0]

	// 테이블 이름 추출 (백틱 처리 추가) - DDL 시작 부분에서만 매칭
	if (!createTableStatement) {
		throw new Error("Unable to parse table name from DDL")
	}

	const dbTableName = createTableStatement.tableName
	const tableName = convertCamelcaseToPascalcase(convertToCamelCase(dbTableName))
	const normalizedStatement = createTableStatement.statement.replace(/\s+/g, " ").trim()

	// 컬럼 정의 추출 (정의 단위로 공백 정규화)
	const definitions = splitColumnDefinitions(createTableStatement.body)
	const primaryKeyColumns = tablePrimaryKeyColumns(definitions)
	const columnsArray = definitions.map((column) => column.replace(/\s+/g, " ").trim()).filter(isValidColumnDefinition)

	const attributes: Column[] = []
	const pkAttributes: Column[] = []

	// PostgreSQL: COMMENT ON COLUMN table.col IS 'comment' 파싱
	const pgColumnComments: Record<string, string> = {}
	const escapedTableName = escapeRegExp(createTableStatement.tableName)
	const pgColumnCommentRegex = new RegExp(
		`COMMENT ON COLUMN\\s+(?:"?\\w+"?\\.)?"?${escapedTableName}"?\\."?(\\w+)"?\\s+IS\\s+'((?:''|[^'])*)'`,
		"gi",
	)
	let pgCommentMatch
	while ((pgCommentMatch = pgColumnCommentRegex.exec(normalizedDdl)) !== null) {
		pgColumnComments[pgCommentMatch[1]] = decodeSqlComment(pgCommentMatch[2])
	}

	// 테이블 COMMENT 파싱
	// MySQL: 컬럼 정의 블록 이후의 테이블 옵션 COMMENT 'table comment'
	const createTableEnd = normalizedDdl.indexOf(normalizedStatement) + normalizedStatement.length
	const tableOptions = extractStatementOptions(normalizedDdl, createTableEnd)
	const mysqlTableCommentMatch = RegExp(/\bCOMMENT\s*=?\s*'((?:''|[^'])*)'/i).exec(tableOptions)
	// PostgreSQL: COMMENT ON TABLE tableName IS 'table comment'
	const pgTableCommentMatch = new RegExp(
		`COMMENT ON TABLE\\s+(?:"?\\w+"?\\.)?"?${escapedTableName}"?\\s+IS\\s+'((?:''|[^'])*)'`,
		"i",
	).exec(normalizedDdl)
	const tableCommentMatch = mysqlTableCommentMatch?.[1] ?? pgTableCommentMatch?.[1]
	const tableComment = tableCommentMatch === undefined ? tableName : decodeSqlComment(tableCommentMatch)

	// 각 컬럼 파싱
	columnsArray.forEach((columnDef) => {
		// 기본 컬럼 정보 추출 (백틱 처리 추가)
		const parts = columnDef.split(" ").filter((part) => part.trim()) // 빈 문자열 제거
		const columnName = parts[0]?.replace(/[`"']/g, "") // 백틱과 따옴표 제거
		const rawDataType = parts[1] ? parts[1].toUpperCase() : ""

		// 컬럼명 유효성 검사
		if (!columnName || columnName.trim() === "") {
			throw new Error(`Invalid column definition: missing column name in "${columnDef}"`)
		}

		// 데이터 타입 유효성 검사
		if (!rawDataType || rawDataType.trim() === "") {
			throw new Error(`Invalid column definition: missing data type for column "${columnName}"`)
		}

		// 데이터 타입에서 크기 정보 제거
		const dataType = RegExp(/^\w+/).exec(rawDataType)?.[0] ?? rawDataType

		// COMMENT와 문자열 리터럴의 내용을 제약 조건으로 해석하지 않는다.
		const columnDefWithoutComment = columnDef.replace(/COMMENT\s+'(?:''|[^'])*'/i, "")
		const constraintText = columnDefWithoutComment.replace(/'(?:''|[^'])*'/g, "''")
		const isPrimaryKey = isPrimaryKeyColumn(parts[0], primaryKeyColumns, constraintText)
		const isNotNull = isPrimaryKey || /\bNOT\s+NULL\b/i.test(constraintText)
		const hasDefault =
			/\b(?:DEFAULT|AUTO_INCREMENT|IDENTITY)\b/i.test(constraintText) || /^(?:SMALL|BIG)?SERIAL$/.test(dataType)

		// camelCase 이름 생성
		const ccName = convertToCamelCase(columnName)

		// MySQL: 인라인 COMMENT 'text' 파싱
		const mysqlCommentMatch = RegExp(/COMMENT\s+'((?:''|[^'])*)'/i).exec(columnDef)
		const comment =
			mysqlCommentMatch?.[1] === undefined
				? (pgColumnComments[columnName] ?? columnName)
				: decodeSqlComment(mysqlCommentMatch[1])

		// NUMBER(15,2)처럼 크기 정보가 매핑에 필요하므로 원본 타입을 넘긴다.
		// rawDataType 은 타입의 첫 단어뿐이라 TIMESTAMP WITH TIME ZONE 의 뒷부분은 컬럼 정의에서 따로 확인한다.
		const hasTimeZone = /\bWITH\s+TIME\s+ZONE\b/i.test(columnDefWithoutComment)
		const javaType = getJavaClassName(hasTimeZone ? `${rawDataType} WITH TIME ZONE` : rawDataType)

		// Column 객체 생성
		const column: Column = {
			ccName,
			columnName,
			isPrimaryKey,
			pcName: convertCamelcaseToPascalcase(ccName),
			dataType,
			javaType,
			comment,
			inputType: getInputType(javaType),
			inputStep: getInputStep(javaType),
			dateTimePattern: getDateTimePattern(javaType),
			isNotNull,
			hasDefault,
		}

		attributes.push(column)
		if (isPrimaryKey) {
			pkAttributes.push(column)
		}
	})

	// 결과가 비어있는지 확인
	if (attributes.length === 0) {
		throw new Error("No valid columns found in DDL")
	}

	// 선언된 키를 찾지 못했을 때 첫 컬럼이나 복합 키의 일부만 WHERE에 쓰면 안 된다.
	if (primaryKeyColumns.length > 0 && pkAttributes.length !== primaryKeyColumns.length) {
		throw new Error(`Cannot resolve PRIMARY KEY columns: ${primaryKeyColumns.join(", ")}`)
	}

	return { tableName, dbTableName, tableComment, attributes, pkAttributes }
}

// DDL 유효성 검사 함수
export function validateDDL(ddl: string): boolean {
	if (!ddl) {
		return false
	}

	// CREATE TABLE 문법 확인 - DDL 시작 부분에 CREATE TABLE이 와야 함 (공백/주석 제외)
	const trimmedDDL = ddl.trim()
	if (!/^\s*CREATE\s+TABLE\s+/i.test(trimmedDDL)) {
		return false
	}

	const createTableStatement = extractCreateTableStatements(ddl)[0]
	if (!createTableStatement) {
		return false
	}

	// 최소한의 컬럼 정의 확인
	if (!createTableStatement.body.trim()) {
		return false
	}

	// 각 컬럼 정의 검증
	const columnDefinitions = createTableStatement.body
	const columnsArray = splitColumnDefinitions(columnDefinitions).filter(isValidColumnDefinition)

	// 각 컬럼에 컬럼명과 자료형이 있는지 확인
	for (const columnDef of columnsArray) {
		const parts = columnDef.split(/\s+/)
		const columnName = parts[0]?.replace(/[`"']/g, "")
		const dataType = parts[1]

		// 컬럼명 검사
		if (!columnName || columnName.trim() === "") {
			return false
		}

		// 자료형 검사
		if (!dataType || dataType.trim() === "") {
			return false
		}
	}

	return true
}
