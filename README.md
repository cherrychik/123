# 성과급 등급 산정을 위한 교원평가 정량평가 입력기

종이 서류 수합과 수기 총점 계산의 번거로움을 줄이기 위해, **관리자(항목·문항·배점·백업/초기화)**, **교사(점수 선택·근거 입력·총점 자동 계산·전자 서명)**, **검토자(자료 확인·보완 요청·순위 산정)** 3개 역할을 역할 기반 접근 제어(Firebase Auth + Firestore Security Rules)로 분리하여 구현한 웹 애플리케이션입니다.

> **데이터 저장 위치 안내**: GitHub 저장소에는 프로그램 소스 코드만 저장됩니다. 학교에서 입력한 평가 기준표, 교원 응답, 전자서명은 GitHub가 아니라 각 학교가 연결한 **Google Firebase(Firestore) 데이터베이스**에 안전하게 분리 저장됩니다.

---

## 1. 다른 학교/새 환경에서 GitHub 코드로 시작하는 방법

이 프로그램은 `.gitignore`를 통해 개인 연결 설정 파일(`firebase-applet-config.json`)을 GitHub 업로드에서 제외하도록 구성되어 있습니다. 다른 학교나 새 계정에서 사용하려면 아래 순서대로 본인 학교의 Firebase 프로젝트를 연결하세요.

### 1단계. 코드 내려받기
```bash
git clone <이_저장소_URL>
cd <저장소_폴더>
npm install
```

### 2단계. Firebase 프로젝트 만들기 (Google 계정만 있으면 무료 Spark 요금제로 시작 가능)
1. [Firebase 콘솔](https://console.firebase.google.com/)에 Google 계정으로 로그인하고 **프로젝트 추가**를 클릭합니다.
2. **Authentication(인증) 설정**:
   - 왼쪽 메뉴 **빌드 > Authentication > 시작하기** 클릭
   - **Sign-in method** 탭에서 **Google**을 선택해 **사용 설정** 후 저장합니다.
3. **Firestore Database 만들기**:
   - 왼쪽 메뉴 **빌드 > Firestore Database > 데이터베이스 만들기** 클릭
   - 위치는 **`asia-northeast3` (서울)** 권장, 보안 규칙은 프로덕션 모드로 생성합니다.
4. **보안 규칙(`firestore.rules`) 적용 (필수)**:
   - Firestore Database 상단의 **규칙(Rules)** 탭으로 이동합니다.
   - 이 저장소 루트에 있는 `firestore.rules` 파일 내용을 전체 복사해 붙여넣고 **게시(Publish)**를 누릅니다.
5. **웹 앱 등록 및 연결 파일(`firebase-applet-config.json`) 만들기**:
   - 왼쪽 상단 **프로젝트 설정(톱니바퀴) > 일반 > 내 앱 > 웹(`</>`)** 아이콘을 눌러 앱을 등록합니다.
   - 발급된 `firebaseConfig` 값을 참고하여, 저장소의 `firebase-applet-config.example.json` 파일을 복사한 뒤 **`firebase-applet-config.json`** 이름으로 저장하고 본인 값을 채웁니다.
   - 일반 Firebase 콘솔에서 기본 데이터베이스를 만들었다면 `"firestoreDatabaseId"` 값은 **`"(default)"`**로 입력합니다.

```json
{
  "projectId": "내-프로젝트-ID",
  "appId": "내-웹-앱-ID",
  "apiKey": "내-웹-API-키",
  "authDomain": "내-프로젝트-ID.firebaseapp.com",
  "firestoreDatabaseId": "(default)",
  "storageBucket": "내-프로젝트-ID.firebasestorage.app",
  "messagingSenderId": "발신자-ID",
  "measurementId": "",
  "oAuthClientId": "",
  "recaptchaSiteKey": ""
}
```

> **주의**: `firebase-applet-config.json` 파일은 내 학교 DB 연결 정보가 들어 있으므로 외부 공개 GitHub 저장소에 커밋하지 마세요(`.gitignore`에 기본 등록되어 있습니다).

---

## 2. 로컬 실행 및 웹 배포 방법

### 로컬 개발 서버 실행
```bash
npm run dev
```
- 접속 주소: `http://localhost:3000`

### 프로덕션 빌드 및 검증
```bash
npm run lint
npm run build
npx eslint firestore.rules
```

### 웹 호스팅 배포 (Vercel / Netlify / Firebase Hosting)
1. **Vercel / Netlify에 GitHub 저장소를 연결해 배포하는 경우**:
   - GitHub 저장소에는 개인 설정 보호를 위해 `firebase-applet-config.json`이 포함되지 않으므로, 호스팅 대시보드의 **Environment Variables(환경변수)**에 아래 7개 값을 등록한 뒤 배포하세요.
     - `VITE_FIREBASE_API_KEY`
     - `VITE_FIREBASE_AUTH_DOMAIN`
     - `VITE_FIREBASE_PROJECT_ID`
     - `VITE_FIREBASE_APP_ID`
     - `VITE_FIREBASE_STORAGE_BUCKET`
     - `VITE_FIREBASE_MESSAGING_SENDER_ID`
     - `VITE_FIREBASE_DATABASE_ID` (Firebase 콘솔에서 기본 DB를 만들었다면 `(default)` 입력, AI Studio에서 만든 프로젝트 DB라면 해당 `firestoreDatabaseId` 입력)
2. **Firebase Hosting으로 직접 배포하는 경우**:
   ```bash
   npm run build
   npm install -g firebase-tools
   firebase login
   firebase init hosting   # Public directory: dist, Single-page app: Yes
   firebase deploy --only hosting
   ```
3. **[중요] Google 로그인 허용 도메인 추가**:
   - 배포가 완료되면 발급된 웹 주소(예: `123.vercel.app`, `my-school-eval.web.app`)를 복사합니다.
   - **Firebase 콘솔 > Authentication > 설정(Settings) > 승인된 도메인(Authorized domains)**에 해당 도메인을 추가해야 실제 배포 주소에서 Google 로그인이 정상 동작합니다.

---

## 3. 최초 관리자 등록 및 학년도 종료·백업·초기화

1. **최초 관리자 등록**:
   - 새 Firebase DB로 처음 접속하면 상단에 **`이 계정을 최초 관리자로 등록`** 배너가 나타납니다.
   - 담당자 Google 계정으로 로그인해 버튼을 1회 클릭하면 관리자로 등록되며, 이후 일반 교사가 관리자 권한을 가져가지 못하도록 잠금 처리됩니다.
   - 공동 관리자나 검토자는 **관리자 설정 > 이메일로 관리자·검토자 사전 지정**에서 Google 이메일을 등록하거나, 해당 교원 로그인 후 역할 변경으로 지정할 수 있습니다.
2. **근거자료 엑셀 백업 (`.xlsx`)**:
   - **관리자 설정 > 자료 백업(엑셀 저장) 및 개인정보 초기화**에서 **`현재까지 입력 내용 엑셀 저장하기`**를 누르면 첫 번째 시트(`전체 요약`)와 **입력 사용자별 개별 시트**(문항별 점수·근거자료·전자서명 이미지 포함)가 담긴 엑셀 파일이 생성됩니다.
3. **개인정보 파기 및 초기화 (2단계 안전 확인)**:
   - **평가 내역만 삭제**: 학년도 변경 시 유용 — 교사가 입력한 점수·근거자료·서명만 삭제하고 평가 기준표와 역할은 유지합니다.
   - **모든 내용 삭제 (전체 초기화)**: 평가 종료 파기·타 학교 이관 시 유용 — 평가 내역, 평가 영역·문항, 사전 초대 목록, 타인 계정 정보를 모두 삭제합니다. 필요 시 `초기 관리자 등록 기록까지 함께 초기화` 옵션을 체크하면 새 학교 관리자가 처음부터 다시 등록할 수 있습니다.

---

## 4. 환경변수 안내 (비밀값 제외)

`.env.example`에 선언된 환경변수 이름:
- `GEMINI_API_KEY`: 호스트 환경 템플릿 변수 (본 애플리케이션은 **AI 호출을 사용하지 않으며** 비어 있어도 정상 동작합니다.)
- `APP_URL`: 애플리케이션 배포/미리보기 기본 URL

---

## 5. 데이터 구조 (`firebase-blueprint.json` 및 Firestore 컬렉션)

1. **`users/{userId}`**
   - `uid`, `displayName`, `role` (`admin` | `teacher` | `reviewer`), `department`, `createdAt`, `updatedAt`
   - 본인 프로필 및 관리자/검토자만 열람 가능하며, 일반 사용자는 스스로 `role`을 승격할 수 없습니다.
2. **`rubricCategories/{categoryId}`**
   - `id`, `title`, `description`, `order`, `createdBy`, `createdAt`, `updatedAt`
   - 관리자만 생성·수정·삭제 가능.
3. **`rubricItems/{itemId}`**
   - `id`, `categoryId`, `title`, `criteria`, `scoreOptions` (선택 가능 배점 숫자 배열), `maxScore`, `order`, `createdBy`, `createdAt`, `updatedAt`
   - 관리자만 생성·수정·삭제 가능하며, 소속 `categoryId` 존재 여부를 Firestore 규칙에서 `exists()`로 검증합니다.
4. **`evaluations/{evaluationId}`**
   - `ownerUid`, `teacherName`, `evaluationDate` (`YYYY-MM-DD`), `responses` (`{ [itemId]: { score, evidence } }`), `totalScore`, `maxPossibleScore`, `signatureSvgPath` (SVG 경로 벡터 또는 도장 서명 문자열), `signatureName`, `status` (`draft` | `submitted` | `revision_requested` | `reviewed`), `reviewerComment`, `reviewerRank`, `reviewedBy`, `isDemo`, `createdAt`, `updatedAt`
   - 작성자 본인, 관리자, 검토자만 열람 가능하며 일반 교사는 타 교사의 평가 기록을 조회·목록화할 수 없습니다.
5. **`systemConfig/adminSetup` 및 `roleInvites/{inviteEmail}`**
   - `systemConfig/adminSetup`: 새 데이터베이스 최초 실행 시 1회에 한해 초기 관리자를 원자적으로 등록(`primaryAdminUid`, `claimedAt`)하며, 관리자 전체 초기화 시 선택적으로 재설정할 수 있습니다.
   - `roleInvites/{inviteEmail}`: 다른 학교 담당자나 공동 관리자·검토자의 Google 이메일을 사전 등록해 첫 로그인 시 자동으로 역할을 부여합니다.

---

## 6. 운용 가정 및 제약·미구현 기능

### 운영 가정
1. **사용 순서**: `관리자 문항·배점 설정 → 교사 점수·근거·서명 입력 및 최종 제출 → 검토자 확인·반려 또는 검토 완료 및 순위 산정`의 3단계 기본 모형을 적용했습니다.
2. **오입력·문제 복구 정책**:
   - 제출 전: `임시 저장` 상태에서 자유롭게 수정
   - 제출 후(검토 완료 전): 교사가 `제출 회수(수정하기)`로 회수 가능
   - 검토 단계: 검토자가 `보완 요청(반려)` 사유를 입력해 교사에게 재작성 요청 가능
   - 개인정보 삭제: 작성자 본인이 기록을 직접 삭제하거나 관리자가 전체 백업 후 일괄 초기화 가능

### 제약 및 미구현 기능 (MVP 범위)
- **성과급 등급(S/A/B 등) 자동 분할 미구현**: 학교별 차등지급률 및 등급 인원 비율 규정이 학교마다 상이하므로, 본 시스템은 **정량 총점 합산과 동점자 포함 순위 산정**까지만 수행합니다.
- **생성형 AI 미사용**: Gemini API 및 기타 AI 호출을 포함하지 않습니다.
- **실제 학생·교원 데이터 미포함**: 기본 탑재 예시 기능은 모두 가상 모형(`김가상`, `이예시`, `박모형`) 데이터만 사용합니다.
- **증빙 파일 업로드(PDF/이미지 바이너리) 미포함**: 개인정보 최소 수집 및 Firestore 1MB 문서 제한에 따라 근거는 텍스트(공문 번호·실적 요약 등)로 입력받습니다.
