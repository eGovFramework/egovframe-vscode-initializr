/**
 * webviewMessageSchema.ts
 *
 * 웹뷰 → 익스텐션 메시지의 런타임 검증 스키마 (zod).
 *
 * 웹뷰는 익스텐션 호스트와 다른 프로세스에서 실행되는 신뢰 경계 밖 입력원이므로
 * (예: 웹뷰 번들 공급망이 변조된 경우), postMessage로 넘어온 값은 이 스키마를
 * 통과한 경우에만 처리한다. 파일 시스템 경로 구성에 쓰이는 필드는 경로 구분자와
 * 상위 디렉터리 참조가 불가능한 문자 집합으로 제한한다 (CWE-22).
 *
 * 이 모듈은 익스텐션 호스트 전용이다. 웹뷰(webview-ui)는 순수 타입인
 * WebviewMessage.ts만 import 하고 이 파일은 import 하지 않는다.
 */

import { z } from "zod"
import { PROJECT_NAME_PATTERN } from "../utils/pathSafety"
import type { WebviewMessage } from "./WebviewMessage"

// 단일 경로 컴포넌트로만 쓸 수 있는 파일명: 경로 구분자(/, \)가 없고, 점으로 시작하거나 연속된 점(..)을 포함할 수 없다
const SAFE_HBS_FILE_PATTERN = /^(?!\.)(?!.*\.\.)[A-Za-z0-9._-]+\.hbs$/
const TEMPLATE_FOLDER_PATTERN = /^[A-Za-z0-9_-]+$/
// 웹뷰 validateCodeConfig와 동일한 Java 패키지명 규칙 — 점으로 구분된 각 세그먼트가 소문자로 시작해야 한다
const JAVA_PACKAGE_PATTERN = /^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)*$/

// templates-context-xml.json은 "변형 템플릿 없음"을 빈 문자열로 표기하므로 빈 문자열도 허용한다
const optionalHbsFileSchema = z.literal("").or(z.string().regex(SAFE_HBS_FILE_PATTERN)).optional()

// 웹뷰는 템플릿의 식별자와 버전만 보낸다. 파일명·다운로드 경로·해시는 호스트가 (templateId, version)으로
// 확장에 번들된 manifest를 조회해 확정하므로, 웹뷰가 임의의 다운로드 URL이나 캐시 경로를 지정할 수 없다.
// 선언되지 않은 키(fileName, downloadUrl 등)는 z.object가 제거한다.
const projectTemplateSchema = z.object({
	displayName: z.string(),
	templateId: z.string(),
	version: z.string(),
})

const projectConfigSchema = z.object({
	// 단일 디렉터리 컴포넌트 규칙 — utils/pathSafety.ts의 assertSafeProjectName과 동일한 패턴
	projectName: z.string().regex(PROJECT_NAME_PATTERN),
	artifactId: z.string(),
	groupId: z.string(),
	version: z.string().optional(),
	url: z.string().optional(),
	outputPath: z.string(),
	template: projectTemplateSchema,
})

const configTemplateSchema = z.object({
	displayName: z.string(),
	templateFolder: z.string().regex(TEMPLATE_FOLDER_PATTERN),
	templateFile: z.string().regex(SAFE_HBS_FILE_PATTERN),
	webView: z.string(),
	fileNameProperty: z.string(),
	javaConfigTemplate: optionalHbsFileSchema,
	yamlTemplate: optionalHbsFileSchema,
	propertiesTemplate: optionalHbsFileSchema,
	description: z.string().optional(),
})

// 템플릿별 폼 필드가 제각각이라 공통 필수 필드만 검증하고 나머지 키는 통과시킨다.
// 출력 파일명(txtFileName 등)은 이후 configGenerator의 sanitizeFileName이 한 번 더 정리한다.
const configFormDataSchema = z.looseObject({
	txtFileName: z.string(),
	generationType: z.enum(["xml", "javaConfig", "yaml", "properties", "json"]),
	outputFolder: z.string().optional(),
})

const columnSchema = z.object({
	ccName: z.string(),
	columnName: z.string(),
	isPrimaryKey: z.boolean(),
	pcName: z.string(),
	dataType: z.string(),
	javaType: z.string(),
	comment: z.string(),
	inputType: z.string(),
	inputStep: z.string(),
	dateTimePattern: z.string(),
	isNotNull: z.boolean(),
	hasDefault: z.boolean(),
})

const templateContextSchema = z.object({
	tableName: z.string(),
	dbTableName: z.string(),
	attributes: z.array(columnSchema),
	pkAttributes: z.array(columnSchema),
	idGeneration: z.object({ pcName: z.string(), method: z.string() }).optional(),
	packageName: z.string(),
	className: z.string(),
	classNameFirstCharLower: z.string(),
	author: z.string(),
	date: z.string(),
	version: z.string(),
})

const egovSettingsSchema = z.object({
	defaultGroupId: z.string().optional(),
	defaultArtifactId: z.string().optional(),
	defaultPackageName: z.string().optional(),
	language: z.string().optional(),
})

// 아키텍처 점검 결과 — src/shared/archCheck.ts의 타입과 1:1 대응
// (선언하지 않은 키는 z.object가 수신 시 제거하므로 타입에 필드를 추가하면 여기에도 반드시 추가한다)
const archCheckResultSchema = z.object({
	filePath: z.string(),
	fileName: z.string(),
	parentPath: z.string(),
	check1: z.boolean(),
	check2: z.boolean(),
	check3: z.boolean(),
	result: z.enum(["OK", "NotFound"]),
	type: z.enum(["Controller", "Service", "DAO"]),
	mappedMethodCount: z.number().int().nonnegative().optional(),
	methodCount: z.number().int().nonnegative().optional(),
	hasClassLevelMapping: z.boolean().optional(),
	// DAO 전용 상세 필드
	daoStyle: z.enum(["ibatisDao", "mybatisDao", "mapperInterface"]).optional(),
	check1Detail: z.string().optional(),
	check2Detail: z.string().optional(),
	check3State: z.enum(["pass", "fail", "skipped"]).optional(),
	check3Detail: z.string().optional(),
	inheritancePath: z.array(z.string()).optional(),
	annotationText: z.string().optional(),
})

// 점검 대상에서 제외된 파일
const skippedFileSchema = z.object({
	filePath: z.string(),
	fileName: z.string(),
	reason: z.enum([
		"abstract",
		"configuration",
		"not-data-access",
		"spring-data",
		"mapstruct",
		"base-class",
		"not-a-class",
		"unreadable",
	]),
	detail: z.string().optional(),
})

const archCheckSummarySchema = z.object({
	totalFiles: z.number(),
	passedFiles: z.number(),
	failedFiles: z.number(),
	results: z.array(archCheckResultSchema),
	skipped: z.array(skippedFileSchema).optional(),
})

const runtimeGenerationSchema = z.enum(["3.x", "4.x", "5.x"])
const generationOrUnknownSchema = z.enum(["3.x", "4.x", "5.x", "unknown"])

// 프로젝트 빌드 점검 결과 — archCheck.ts의 RequiredLibraryCheck / BuildModuleCheck / ProjectCheckSummary와 1:1 대응
const requiredLibraryCheckSchema = z.object({
	name: z.enum(["ptl-mvc", "fdl-cmmn", "fdl-logging", "psl-dataaccess"]),
	status: z.enum(["direct", "transitive", "excluded", "missing", "unknown"]),
	via: z.array(z.string()).optional(),
	evidence: z.string(),
})

const buildModuleCheckSchema = z.object({
	buildFile: z.string(),
	buildTool: z.enum(["maven", "gradle", "gradle-kts"]),
	aggregate: z.boolean(),
	runtime: z.object({
		generation: generationOrUnknownSchema,
		version: z.string().optional(),
		source: z.enum(["property", "bom", "dependency-version", "artifact-pattern", "manual", "none"]),
		evidence: z.string(),
	}),
	requiredLibraries: z.array(requiredLibraryCheckSchema),
	result: z.enum(["OK", "NotFound", "Unknown", "Skipped"]),
	notes: z.array(z.string()).optional(),
})

// 데이터 접근 설정 정보 — archCheck.ts의 DataAccessConfigFinding / DataAccessConfigInfo / UnclassifiedDataAccessFile과 1:1 대응
const dataAccessConfigFindingSchema = z.object({
	kind: z.enum([
		"sqlMapClientFactoryBean",
		"sqlSessionFactoryBean",
		"mapperConfigurer",
		"mapperScan",
		"mybatisStarter",
		"mapperLocations",
	]),
	filePath: z.string(),
	fileName: z.string(),
	evidence: z.string(),
})

const unclassifiedDataAccessFileSchema = z.object({
	filePath: z.string(),
	fileName: z.string(),
	relativePath: z.string(),
	evidence: z.string(),
})

const projectCheckSummarySchema = z.object({
	generation: generationOrUnknownSchema,
	version: z.string().optional(),
	versionConsistency: z.object({
		state: z.enum(["pass", "fail", "skipped"]),
		versions: z.array(z.string()),
		evidence: z.string(),
	}),
	modules: z.array(buildModuleCheckSchema),
	result: z.enum(["OK", "NotFound", "Unknown"]),
	dataAccessConfig: z
		.object({
			findings: z.array(dataAccessConfigFindingSchema),
			warnings: z.array(z.string()),
		})
		.optional(),
	unclassifiedDataAccessFiles: z.array(unclassifiedDataAccessFileSchema).optional(),
})

const archCheckResultsSchema = z.object({
	Controller: archCheckSummarySchema.optional(),
	Service: archCheckSummarySchema.optional(),
	DAO: archCheckSummarySchema.optional(),
	project: projectCheckSummarySchema.optional(),
})

const webviewScopeSchema = z.enum(["projects", "code", "config", "settings", "archCheck"])

/** 페이로드 없이 type만 전달하는 단순 요청 메시지 */
const simpleMessage = <T extends string>(type: T) => z.object({ type: z.literal(type) })
const scopedRequest = <T extends string>(type: T) => z.object({ type: z.literal(type), scope: webviewScopeSchema.optional() })

export const webviewMessageSchema = z.discriminatedUnion("type", [
	simpleMessage("webviewDidLaunch"),
	scopedRequest("selectOutputPath"),
	simpleMessage("generateProjectByCommand"),
	scopedRequest("getWorkspacePath"),
	simpleMessage("getDefaultSettings"),
	simpleMessage("openPackageSettings"),
	simpleMessage("getSampleDDLs"),
	simpleMessage("getCurrentTheme"),
	simpleMessage("selectConfigFilePath"),
	scopedRequest("getEgovSettings"),
	simpleMessage("getExtensionInfo"),
	simpleMessage("getProjectTemplates"),
	simpleMessage("getConfigTemplates"),
	scopedRequest("selectProjectPath"),
	z.object({
		type: z.literal("generateProject"),
		projectConfig: projectConfigSchema,
		method: z.enum(["form", "command"]),
	}),
	z.object({
		type: z.literal("generateCode"),
		ddl: z.string(),
		// 파일 생성 직전에만 전송되고 웹뷰(validateCodeConfig)가 같은 패턴으로 선검증하므로
		// 엄격 규칙을 적용해도 정상 사용 흐름을 막지 않는다
		packageName: z.string().regex(JAVA_PACKAGE_PATTERN).optional(),
		outputPath: z.string().optional(),
	}),
	z.object({
		type: z.literal("uploadTemplates"),
		ddl: z.string(),
		packageName: z.string().optional(),
	}),
	z.object({
		type: z.literal("downloadTemplateContext"),
		ddl: z.string(),
		context: templateContextSchema,
	}),
	// validateDDLOnly / validateAndPreview는 타이핑 도중(debounce)에도 전송되므로
	// packageName에 패턴 검증을 걸지 않는다 — 파일을 쓰지 않는 미리보기 전용 경로다.
	z.object({
		type: z.literal("validateDDLOnly"),
		ddl: z.string(),
		packageName: z.string().optional(),
	}),
	z.object({
		type: z.literal("validateAndPreview"),
		ddl: z.string(),
		packageName: z.string().optional(),
	}),
	z.object({
		type: z.literal("generateConfig"),
		template: configTemplateSchema,
		formData: configFormDataSchema,
	}),
	z.object({
		type: z.literal("selectOutputFolder"),
		formData: configFormDataSchema,
	}),
	z.object({
		type: z.literal("showError"),
		value: z.string(),
	}),
	z.object({
		type: z.literal("showWarning"),
		value: z.string(),
	}),
	z.object({
		type: z.literal("updateEgovSettings"),
		settings: egovSettingsSchema,
	}),
	// projectPath/filePath는 OS 파일 선택 다이얼로그나 점검 결과에서 온 절대 경로라
	// 패턴으로 제한할 수 없다 — 아키텍처 점검은 사용자가 지정한 임의 프로젝트를 읽는 기능이다.
	z.object({
		type: z.literal("startArchCheck"),
		projectPath: z.string(),
		runtimeGeneration: runtimeGenerationSchema.optional(),
	}),
	z.object({
		type: z.literal("exportArchResults"),
		results: archCheckResultsSchema,
		projectPath: z.string(),
	}),
	z.object({
		type: z.literal("openFile"),
		filePath: z.string(),
	}),
])

type ParsedWebviewMessage = z.output<typeof webviewMessageSchema>

// ---------------------------------------------------------------------------
// 컴파일 타임 계약 동기화 검증 — 아래 두 상수가 컴파일되지 않으면
// WebviewMessage 타입과 zod 스키마가 어긋난 것이다.
// ---------------------------------------------------------------------------

type Extends<A, B> = [A] extends [B] ? true : false

// 스키마가 통과시킨 값은 항상 WebviewMessage여야 한다
const _schemaOutputIsWebviewMessage: Extends<ParsedWebviewMessage, WebviewMessage> = true
// WebviewMessage의 모든 type 판별자는 스키마에 대응 항목이 있어야 한다
const _everyMessageTypeHasSchema: Extends<WebviewMessage["type"], ParsedWebviewMessage["type"]> = true

export type WebviewMessageParseResult = { success: true; message: WebviewMessage } | { success: false; error: string }

/**
 * postMessage로 수신한 원시 값을 검증한다.
 * 실패 시 예외를 던지지 않고 사유 문자열을 반환한다.
 */
export function parseWebviewMessage(rawMessage: unknown): WebviewMessageParseResult {
	const result = webviewMessageSchema.safeParse(rawMessage)
	if (result.success) {
		return { success: true, message: result.data }
	}

	const receivedType =
		rawMessage !== null && typeof rawMessage === "object" && "type" in rawMessage
			? String((rawMessage as { type: unknown }).type)
			: typeof rawMessage
	const issues = result.error.issues
		.slice(0, 5)
		.map((issue) => `${issue.path.map(String).join(".") || "(root)"}: ${issue.message}`)
		.join("; ")
	return { success: false, error: `type "${receivedType}": ${issues}` }
}
