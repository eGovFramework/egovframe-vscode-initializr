# Changelog

## v5.1.1 (2026-12-01)
- Project Generation
  - 이전 버전(4.3.2) 템플릿으로 생성할 때 POM 파일의 다운로드나 해시 검증에서 실패하면 압축만 풀린 프로젝트 폴더가 남아, 다시 시도해도 "Project directory already exists"로 중단되던 문제 수정 — 이번 생성에서 만든 폴더를 실패 시 정리
  - 템플릿 프로젝트 업데이트 및 프로젝트 템플릿 매니페스트(`templates-projects.json`)의 4.3.2 해시·크기와 5.1.0 크기를 최신 템플릿 산출물 기준으로 갱신
- Config Generation
  - 설정 템플릿 메타데이터(`templates-context-xml.json`)의 Time-Based Rolling File Appender 항목이 없는 Java Config 템플릿(`timeBasedRollingFile-java.hbs`)을 가리키던 문제 수정 — XML·YAML·Properties 템플릿과 같은 Log4j2 구성(RollingFile, TimeBasedTriggeringPolicy, Logger 3종과 Root)을 적용하는 Java Config 템플릿으로 작성.

## v5.1.0 (2026-11-26)
- Architecture Check 탭 및 기능 신설
- Code Generation
  - DDL 입력 내용을 기반으로 테이블, 컬럼, PK/FK, 1:N 관계를 표시하는 ERD Preview 추가 (Refs: PR #10)
  - DDL COMMENT를 파싱해 VO 필드 주석에 반영 (Refs: PR #18)
  - NUMBER 타입을 정밀도/스케일 기반으로 매핑하고 누락된 SQL 타입 보강 (Refs: PR #19)
  - TEXT/BLOB/BYTE 타입을 각각 String/byte[]/byte[]로 변환하도록 매핑 추가 (Refs: PR #16)
  - ERD Preview에서 컬럼 COMMENT 본문의 "primary key"·"references" 문구를 제약조건으로 오인해 PK/FK가 잘못 표시되던 문제 수정 (Refs: PR #33)
  - 생성된 MyBatis Mapper XML과 JSP가 프로젝트 템플릿이 읽지 않는 위치에 만들어져 목록 화면이 500(`Invalid bound statement`)·404로 실패하던 문제 수정 — Mapper XML은 `src/main/resources/egovframework/sqlmap/example/mappers/`, JSP는 `src/main/webapp/WEB-INF/jsp/egovframework/example/<table>/`에 생성 (Web Project·Boot > Web Project 템플릿의 매퍼 위치·뷰 리졸버 접두어와 일치, 패키지명과 무관하게 고정)
  - 생성된 Thymeleaf 등록/수정 화면이 정의되지 않은 `contextPath` 변수를 참조해 등록·수정·삭제·목록 버튼이 동작하지 않던 문제 수정 — 목록 화면을 포함해 폼 action을 Thymeleaf 링크 표현식(`[[@{...}]]`)으로 생성하여 컨텍스트 경로가 루트가 아닌 환경에서도 동작
  - 생성된 Thymeleaf 등록/수정 화면의 `th:errors`가 `*price`처럼 잘못 렌더링되어 바인딩 오류 시 500이 발생하던 문제 수정
  - 생성된 Controller의 미사용 `RequestParam` import 제거, VO의 `EgovNullCheck` import를 사용부와 함께 주석 처리
  - 날짜·시간 컬럼을 화면에서 입력할 수 없던 문제 수정 — DATE/TIME/DATETIME/TIMESTAMP를 `java.time.LocalDate`/`LocalTime`/`LocalDateTime`으로 매핑하고 VO 필드에 `@DateTimeFormat`을 붙여 `date`·`time`·`datetime-local` 입력란의 값이 그대로 바인딩되도록 함 (기존에는 `java.sql.Timestamp` 등으로 매핑되어 `yyyy-MM-dd HH:mm:ss` 형식만 받고 빈 값은 오류). `WITH TIME ZONE` 컬럼은 기존 `java.sql` 매핑 유지
  - 비운 입력란이 빈 문자열(`''`)로 저장되어 NULL 허용 FK 컬럼을 비우면 FK 위반으로 등록이 실패하던 문제 수정 — 생성된 Controller에 `@InitBinder`로 `StringTrimmerEditor(true)`를 등록해 빈 문자열을 null로 변환
  - 값을 비운 컬럼에 NULL이 저장되어 DDL의 DEFAULT가 적용되지 않던 문제 수정 — 생성된 Mapper의 INSERT가 값이 있는 컬럼만 포함하도록 `<trim>`/`<if>`로 변경
  - 삭제되었거나 없는 글의 수정 화면에 접근하면 NullPointerException이 나던 문제 수정 — 생성된 ServiceImpl이 조회 결과가 없으면 `info.nodata.msg` 예외를 던짐
  - 생성된 등록/수정 화면(Thymeleaf·JSP)의 입력란을 컬럼 타입에 맞게 생성 — 숫자는 `type="number"`, 날짜·시간은 `date`·`time`·`datetime-local`, Boolean은 빈 값·true·false 선택란. 템플릿 컨텍스트의 컬럼 정보에 `inputType`·`inputStep`·`dateTimePattern` 추가
  - 생성된 등록/수정 화면에서 NOT NULL 컬럼을 비운 채 저장하면 DB 제약 위반으로 500이 나던 문제 수정 — DDL의 NOT NULL·DEFAULT를 읽어 필수 입력란에 `required`를 붙이고(DEFAULT가 있는 컬럼은 수정 화면에서만 필수), 등록·수정 전에 `reportValidity()`로 브라우저 입력 검사를 실행. 템플릿 컨텍스트의 컬럼 정보에 `isNotNull`·`hasDefault` 추가
- Config Generation
  - AOP 트랜잭션 설정 템플릿에서 txAdvisor의 잘못된 직접 메서드 호출 수정 (Refs: PR #12)
  - TransactionForm의 READ_UNCOMMITTED 오타 수정 (Refs: PR #9)
- Internationalization
  - 웹뷰 UI(*.tsx) 다국어(i18n) 처리 (Refs: PR #29)
- Project Generation
  - modulith 카테고리 신설
  - 구버전(4.3.x) 템플릿 다운로드 캐시를 확장 설치 디렉터리 밖인 VS Code globalStorage(`<globalStorageUri>/template-cache/{examples,pom}/<version>/`)로 이동 — 확장 업데이트 후에도 캐시가 유지되고 VSIX 패키징에 섞여 들어가지 않으며, manifest가 버전마다 같은 파일명을 써도 서로 덮어쓰지 않음. 임시 파일 이름에 프로세스 ID를 넣어 여러 창의 동시 다운로드가 겹치지 않게 하고, 하루 넘게 남은 임시 파일은 다음 다운로드 때 정리
  - 템플릿 무결성 검증에 실패하면 Projects 탭에 확장 업데이트·캐시 삭제 안내를 표시
  - 표준프레임워크 실행환경 5.1 베타 버전 및 4.3.2 버전이 적용된 템플릿으로 최신화
- Security
  - GitHub Releases에서 내려받는 구버전 템플릿 ZIP·POM의 sha256을 manifest(`templates-projects.json`의 `sha256`/`pomSha256`)에 기록하고, 다운로드 직후와 캐시 사용 시마다 대조해 일치할 때만 압축 해제 — 해시가 기록되지 않은 항목은 다운로드를 거부하고, 불일치한 캐시는 삭제 후 한 번 다시 받음
  - 템플릿 다운로드가 웹뷰가 보낸 downloadUrl·파일명을 그대로 신뢰하던 문제 수정 — 웹뷰는 templateId·version만 보내고 호스트가 번들 manifest에서 다운로드 경로·파일명을 확정
  - 템플릿 다운로드에 https 강제, 리다이렉트 횟수 상한(5회)·https 유지, 응답 크기 상한(200MB), 소켓 타임아웃을 적용하고 임시 파일에 받아 검증 후 캐시로 이동
- Refactoring
  - 컬럼 유효성 검사 로직 분리 (Refs: PR #13)
  - 불필요한 try/catch(no-useless-catch) 제거 (codeGenerator.ts) (Refs: PR #24)

## v5.0.7 (2026-10-16)
- Project Generation
  - egovframe-msa-common-components 템플릿 프로젝트에서 모바일 신분증 소스코드 제거
- Code Generation
  - CRUD 안내 문구의 뷰 파일명 표기를 실제 생성 파일명과 일치시킴
  - 컬럼 COMMENT 본문에 "primary key" 문구가 있을 때 해당 컬럼이 PK로 오분류되어 생성 SQL의 WHERE 절이 잘못되던 문제 수정 (Refs: PR #27)
  - COMMENT·DEFAULT 문자열 안의 콤마·괄호 때문에 컬럼 분리가 깨져 DDL 파싱과 CRUD 코드 생성이 실패하던 문제 수정 (Refs: PR #34)
  - 생성된 MyBatis Mapper의 LIKE 검색이 문자열 결합에 `||`를 사용해 MySQL 기본 설정(PIPES_AS_CONCAT 미적용)에서 검색 조건이 무시되고 검색어와 무관하게 전체 행이 반환되던 문제 수정 — 방언 중립인 `<bind>`로 교체 (Refs: PR #35)
  - 코드 생성 실패 사유가 "알 수 없는 오류"로 대체되던 문제 수정 — 익스텐션 → 웹뷰 응답에 탭 스코프를 부여하고 실패 사유 페이로드를 text로 통일. 다른 탭의 실패가 Config 탭 오류 화면이나 Output Path 덮어쓰기로 번지지 않고, 프로젝트 템플릿 로드 실패는 Projects 탭에 표시된다 (Refs: PR #36)
  - Java 패키지명과 groupId 검증을 통일해 연속된 점과 숫자로 시작하는 세그먼트를 거부하도록 수정 (Refs: PR #37)
  - 생성된 JSP 화면이 요청 파라미터를 이스케이프 없이 출력해 반사형 XSS가 가능하던 문제 수정 — 등록/수정 화면의 검색 조건 hidden 필드와 목록 화면의 검색어 입력 필드를 `c:out`으로 감쌈 (Refs: PR #39)
  - 생성된 Thymeleaf 등록/수정 화면이 PK 컬럼마다 `<div>`를 하나 더 열고 닫지 않아 버튼 영역이 입력 필드 영역(fieldset) 안으로 들어가던 문제 수정 — PK 분기에 중복으로 열려 있던 `form-group` 여는 태그 제거 (Refs: PR #40)
  - 생성된 Thymeleaf 등록/수정 화면에 `<title>`이 하나도 출력되지 않던 문제 수정 — 두 `<title>`의 `th:if` 조건만 `${}` 없이 쓰여 registerFlag가 변수가 아닌 리터럴 토큰으로 평가되던 것을 같은 파일의 나머지 조건 표기에 맞춤 (Refs: PR #41)
  - Code 탭이 설정 화면을 다녀오는 등 기본 설정(egovSettings)을 다시 받을 때 사용자가 입력한 Package Name을 기본값으로 덮어쓰던 문제 수정 — 값이 직전 기본값 그대로일 때만 설정값으로 채우고, 기본값 복원은 입력란 옆 버튼에 맡김 (Refs: PR #42)
- Security
  - adm-zip 0.6.0으로 업데이트하여 CVE-2026-39244 취약점 해소
- Refactoring
  - 발신처 없는 switchEgovTab 메시지 리스너 제거
  - TS 7.0 대비 웹뷰 tsconfig(tsconfig.app.json)의 deprecated baseUrl 제거 및 paths 상대화
  - 발신자 없는 transferDDLToCodeView 메시지 경로 제거
  - TS 7.0 대비 루트 tsconfig의 deprecated baseUrl 제거 및 paths 상대화
  - 미사용 경로 별칭 @api·@integrations·@services·@packages 제거

## v5.0.6 (2026-07-15)
- Code Generation
  - Monaco SQL Worker가 CSP(default-src 'none')에 막혀 동작하지 않던 문제 수정
  - MyBatis Mapper SQL이 Java 클래스명 대신 실제 DB 테이블명(DDL 원본 테이블명)을 사용하도록 수정 (Refs: PR #23)
  - UPDATE 구문 SET 절에서 PK 컬럼을 제외하도록 수정 (Refs: PR #6)
  - 컬럼명에서 언더스코어 뒤에 숫자가 오는 경우(addr_1 등) camelCase 변환이 누락되어 언더스코어가 남던 문제 수정 (Refs: PR #28)
- Project Generation
  - POM 생성 시 입력값(프로젝트명·groupId 등)에 `$`가 포함되면 `String.replace`의 치환 특수 시퀀스로 해석되어 pom.xml이 손상되던 문제 수정 (Refs: PR #25)
  - Group ID 검증이 연속된 점(com..example)과 숫자로 시작하는 세그먼트(com.123)를 허용해 잘못된 Maven groupId가 생성되던 문제 수정 (Refs: PR #30)
  - Security: 프로젝트명·설정 파일명 입력에 경로 조작(CWE-22) 검증 추가 — 생성 결과가 지정한 출력 디렉터리를 벗어나지 못하도록 봉쇄 (Refs: PR #31)
  - VS Code 1.128(Node.js 24.17.0)에서 zip 파일 압축해제 시 hang 발생 오류 수정: extract-zip → adm-zip 으로 교체
  - 템플릿 보안 취약점 업데이트(NCSC, 국정원, KISA):
    - egovframe-ai-rag-langchain4j
    - egovframe-ai-rag-springai
    - egovframe-boot-simple-backend
    - egovframe-boot-simple-frontend
    - egovframe-boot-web
    - egovframe-mobile-deviceapi
    - egovframe-msa-common-components
    - egovframe-msa-portal-backend
    - egovframe-template-common-components
    - egovframe-template-enterprise
    - egovframe-template-portal
    - egovframe-web
- Security
  - 웹뷰 → 익스텐션 메시지를 판별 유니온 타입으로 확정하고 zod 기반 런타임 검증 추가 — 경로 구성에 쓰이는 필드는 안전한 문자 집합으로 제한
  - 웹뷰에 CSP 적용
  - handlebars 4.7.9 업데이트로 JS Injection·Prototype Pollution 등 취약점 8종 해소 (Refs: PR #20)
  - vite 6.4.3 업데이트로 dev server 취약점 7종 해소 (Refs: PR #21)
- Refactoring
  - Controller의 테마 변경 이벤트 리스너를 Disposable로 정리해 리소스 누수 방지 (Refs: PR #17)
  - 미사용 git 유틸리티(src/utils/git.ts) 제거

## v5.0.5 (2026-05-18)
- Project Generation
  - 템플릿 보안 취약점 업데이트(KISA): Common Components, Boot Simple Homepage (Backend/Frontend), MSA Portal (Backend)

## v5.0.4 (2026-04-10)
- Project Generation 
  - 템플릿 보안 취약점 업데이트(KISA): egovframe-boot-simple-backend 
  - 기타 템플릿 오류 수정

## v5.0.3 (2026-03-31)
- v5.0.x Initial official Release
- Project Generation
  - AI 카테고리에 **RAG Project (LangChain4j) 템플릿 추가**
  - 표준프레임워크 실행환경 5.0 정식버전이 적용된 템플릿으로 최신화
- Code Generation
  - 기본적인 SQL Validation만 수행하는 "generic" dialect 옵션 추가
  - Thymeleaf 핸들바 템플릿 2종 생성 경로 수정
  - PackageName 검증 기능 강화
  - 선택한 dialect에 따른 sample DDL 필터링 개선
- Config Generation
  - 입력 필드의 특수문자 및 숫자에 대한 검증 기능 추가
  - Handlebars 템플릿 비교 연산자 오류 수정
- Egov Settings
  - **언어 선택 옵션** 추가 (Refs: PR #1)
  - 입력값 검증 기능 추가
  - Save Settings 버튼 클릭 시 저장 성공 또는 실패 여부를 시각적으로 확인할 수 있도록 개선

## v5.0.2 Beta (2026-01-06)
- sample-thymeleaf-register.hbs 핸들바 파싱 오류 수정

## v5.0.1 Beta (2026-01-06)
- sample-controller-template.hbs 핸들바 파싱 오류 수정

## v5.0.0 Beta (2025-12-04)
- v5.0.x Initial Beta Release
