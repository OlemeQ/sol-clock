# 배포 기록 분리·의존성 고정·git 도입 — 2026-12-11

앱 화면과 동작은 바뀌지 않았다. 배포·관리 쪽 세 가지를 고쳤다. 증거 파일은 `verification/maintenance/`에 있다.

## 1. 정적 업데이트 스크립트가 검증 기록을 덮어쓰던 문제

### 현상

- `scripts/update-local.mjs`는 실행할 때마다 백업을 `verification/auto-cycle/installed-before/`에, 결과를 `verification/auto-cycle/installed-update.json`에 썼다. 경로가 고정되어 있었다.
- 그래서 자동 순환 검증 기록이 이후 알림음 배포 기록으로 덮어써졌다. `auto-cycle/installed-update.json`과 `watch-beep/installed-update.json`의 `checkedAt`이 둘 다 `2026-11-06T05:55:30.148Z`이다(`old-records.txt`). 원래 자동 순환 기록은 되살릴 수 없고, 알림음 작업 때 따로 복사해 둔 `watch-beep/prior-installed-update.json`(05:03:00Z)만 남아 있다.
- 백업은 기존 폴더 위에 덧복사되어 `installed-before/assets`에 여러 배포의 JS·CSS가 8개 섞여 쌓였다.
- 이 스크립트는 `dist`만 갱신하는데, 서버 스크립트가 바뀌었는지는 알려 주지 않았다.

이전 기록 폴더(`auto-cycle/`, `watch-beep/` 등)는 당시 증거이므로 손대지 않았다.

### 수정 (`scripts/update-local.mjs`)

- 백업: 실행마다 `.deploy-backups/<UTC 시각>/`에 새로 만든다. 같은 이름이 있으면 덮어쓰지 않고 실패한다. 최근 5개만 남긴다. 이 폴더는 프로젝트 밖으로 나갈 필요가 없어 git과 ZIP에서 뺐다.
- 기록: 실행마다 `verification/deploys/<UTC 시각>.json`을 새로 쓴다(`wx`, 이미 있으면 실패). 기록에는 백업 위치와 `serverCurrent`가 함께 들어간다.
- 서버 확인: 설치된 `server.mjs`와 `scripts/local-server.mjs`를 바이트 단위로 비교한다. 다르거나 없으면 경고를 출력하고 `serverCurrent: false`로 남긴다. `dist` 갱신 자체는 성공으로 끝난다.
- 기존 동작은 그대로다: 설치본이 없으면 실행하지 않음, 새 자산 → `index.html` → `sw.js` 순서의 교체, 기존 해시 자산 유지, HTTP 응답 바이트 확인, LaunchAgent·서버 미변경.
- 다른 경로·주소로 시험할 수 있게 본체를 `updateLocal({ project, target, origin, now, keepBackups })`로 분리했다.

### 테스트 (`tests/update-local.test.ts`, 신규 6개)

임시 폴더와 실제 `createStaticServer`를 써서 확인한다.

- 빌드를 설치하고 이전 해시 자산을 남긴다.
- 두 번 실행하면 기록 2개와 백업 2개가 따로 생기고, 각 백업은 그 실행 직전의 설치본만 담는다.
- 백업은 지정한 개수만 남고 기록은 모두 남는다.
- 설치된 서버가 다르거나 없으면 `serverCurrent: false`.
- 서버가 빌드와 다른 내용을 주면 `HTTP build mismatch`로 실패한다.
- 설치본이 없으면 백업도 만들지 않고 실패한다.

### 실제 설치본 반영 (`deploy.log`)

- `node scripts/update-local.mjs`: 종료 코드 0, HTTP 파일 9개 일치, `serverCurrent: true`.
- 서버 PID 5973 유지, LaunchAgent 미변경.
- 기록 `verification/deploys/2026-12-11T08-14-41-485Z.json`과 백업 `.deploy-backups/2026-12-11T08-14-41-485Z/`가 생겼다.
- 이전 기록의 `checkedAt`은 바뀌지 않았다(`old-records.txt`).

## 2. 의존성 버전 고정

- `package.json`의 개발 의존성이 모두 `"latest"`였다. `npm ci`는 lock 파일대로 설치하지만, `npm install`이나 lock 재생성 때는 메이저 버전이 바로 올라갈 수 있었다.
- 지금 설치·검증된 버전으로 정확히 고정했다: `@playwright/test` 1.64.1, `typescript` 7.0.2, `vite` 8.3.5, `vitest` 5.0.5, `@types/node` 26.6.6.
- `npm install --package-lock-only`로 lock을 맞췄다. 바뀐 것은 lock의 루트 항목뿐이고, 나머지 패키지 항목은 이전과 같다(`dependencies.txt`).

## 3. git 도입

- 프로젝트 폴더에 git 저장소를 만들고 현재 상태를 첫 커밋으로 남겼다.
- `.gitignore`: 기존 `node_modules/`, `dist/`, `playwright-report/`, `test-results/`에 `.deploy-backups/`, `.DS_Store`를 더했다.
- `dist/`는 git에는 넣지 않는다(빌드로 다시 만든다). ZIP에는 지금처럼 빌드된 `dist`를 넣는다.

## 4. 브라우저 테스트가 설치된 빌드를 시험하던 문제 (추가, 같은 날)

### 현상

- `playwright.config.ts`는 `npm start`(포트 4173)를 `reuseExistingServer: !CI`로 띄웠다.
- 4173은 LaunchAgent 서버가 늘 쓰는 포트이고, 그 서버는 `~/Library/Application Support/Sol Clock/dist`(설치본)를 내보낸다.
- 그래서 서비스가 떠 있는 Mac에서 `npm run test:browser`를 돌리면 Playwright가 그 서버를 그대로 재사용해, 프로젝트 빌드가 아니라 **설치본**을 시험했다. 새 코드가 틀려도 설치본이 정상이면 통과할 수 있었다.
- 그동안 통과 결과가 맞았던 것은 시험 직전에 설치본을 프로젝트 빌드와 같게 맞춰 두었거나, 별도 설정(`playwright.autocycle.config.ts`, 포트 4175)을 썼기 때문이다.

### 수정 (`playwright.config.ts`)

- 시험용 정적 서버를 전용 포트 4175에서 `node scripts/local-server.mjs --root dist --port 4175`로 띄운다. 프로젝트의 `dist`를 내보낸다.
- 이 서버는 `reuseExistingServer: false`다. 4175에 다른 것이 떠 있으면 재사용하지 않고 실패한다.
- 같은 일을 하던 `playwright.autocycle.config.ts`는 필요 없어져 지웠다.
- 하위 경로 검증용 `vite preview`(4174)는 원래 프로젝트 빌드를 내보내므로 그대로 두었다.

### 확인 (`verification/test-config/`)

- LaunchAgent 서버(PID 5973, 4173)가 떠 있는 상태에서 `npm run test:browser`: 104개 통과, 종료 코드 0(`browser.log`). 실행 후 4173 서버 PID는 그대로이고 4175는 비워졌다.
- 프로젝트 빌드를 시험한다는 증거(`project-build-probe.log`): 프로젝트 `dist/index.html`에서만 기록 버튼 ID를 일부러 바꾸고 기록 테스트를 돌리자 3개가 모두 실패했다. 설치본은 그대로였다. 다시 빌드한 뒤 3개 통과, 설치본과 프로젝트 빌드가 같음을 확인했다.
- 변경 파일: `playwright.config.ts`, `playwright.autocycle.config.ts`(삭제), `README.md`(테스트 명령 설명).

## 5. 저장소의 절대경로 정리 (추가, 같은 날)

GitHub 비공개 저장소에 올린 뒤, 기록 파일에 이 Mac의 절대경로가 남아 있어 정리했다.

- 대상: 추적 파일 32개, 54곳. 프로젝트 폴더 경로가 32곳(테스트 로그 첫 줄, 배포 기록의 `backup`, 출력의 `Record:` 등), 홈 폴더 아래 경로(`~/Library/...`)가 22곳이었다. 예시 plist(`macos/com.local.sol-clock.plist`)도 포함한다.
- 방법: `scripts/redact-paths.mjs`(신규)로 `verification/` 아래 텍스트 파일의 프로젝트 경로는 상대경로(`.`, `verification/...`)로, 홈 폴더는 `~`로 바꿨다. 이미지 파일은 건드리지 않는다. 예시 plist는 `/Users/YOUR_NAME/...`으로 바꿨다(`plutil -lint` 통과). 저장된 `lsof` 출력의 사용자 이름 열 하나는 `USER`로 바꿨다.
- 이 정리로 과거 검증 기록의 경로 문자열만 바뀌었다. 해시·수치·결과는 그대로다.
- 재발 방지: `scripts/update-local.mjs`가 배포 기록에 `target`은 `~/...`, `backup`은 프로젝트 기준 상대경로로 쓰고, 출력의 `Record:`도 상대경로로 보인다. 앞으로 로그를 저장한 뒤 커밋 전에 `node scripts/redact-paths.mjs`를 실행한다.
- 확인: 정리 후 추적 파일에서 홈 폴더 절대경로와 사용자 이름이 0건. 단위 테스트 86개(신규: 상대 백업 경로 확인 1건, 경로 치환 1건), 타입 검사·Prettier 검사 통과. 실제 배포 기록 `verification/deploys/2026-12-11T09-18-03-416Z.json`에 절대경로 없음.
- 남은 점: 이 정리 전 커밋들은 GitHub 이력에 절대경로를 그대로 담고 있다.

## 6. 공개 전 정리 (추가, 같은 날)

저장소를 공개하기 전에 점검하고 정리했다.

- 알림음 출처 페이지를 통째로 저장한 `verification/watch-beep/source-page.html`(48KB)을 모든 커밋에서 지웠다. 소리는 CC0이지만 페이지의 글·HTML은 CC0가 아니어서 다시 배포할 근거가 없다. 출처 URL·라이선스·원본 해시는 `THIRD_PARTY_NOTICES.md`에 그대로 있다. 각 커밋의 `SHA256SUMS`에서도 해당 줄을 지웠다.
- `LICENSE`(MIT)를 추가하고 `package.json`에 `"license": "MIT"`를 적었다. 의존성은 모두 MIT 또는 Apache-2.0이다.
- 점검 결과: 커밋 전체에서 절대경로·사용자 이름·컴퓨터 이름·이메일·토큰 0건, 커밋 작성자는 GitHub noreply 주소만 사용, 이미지 메타데이터는 해상도 정보뿐, 파일에 나오는 IP는 `time.apple.com`의 공개 주소뿐이다.

## 7. 공개 저장소 정리 (추가, 같은 날)

- 검증 문서 12개(`*-VERIFICATION.md`)를 저장소 맨 위에서 `docs/`로 옮겼다. 증거 파일은 그대로 `verification/`에 있다. README·AGENTS.md의 참조를 고쳤고, 저장소 안 Markdown 상대 링크를 모두 따라가 끊긴 링크 0건을 확인했다.
- 두 README 맨 위에 화면 사진을 넣었다(`docs/images/screenshot-dark.png`, `screenshot-light.png`). 프로젝트 빌드를 전용 포트 4175로 띄우고 WebKit 1440×900에서 시험용 기록과 고정 시각(서울 14:41, 집중 12분 26초 경과 상태)으로 찍었다. 표준시 오차 문구는 촬영 때 실제 측정값이다. GitHub의 밝은 화면에서는 라이트 사진이 나온다.
- GitHub Actions(`.github/workflows/ci.yml`)를 추가했다. `main`에 push하거나 PR을 열면 Ubuntu와 Node 26에서 `npm ci`, `format:check`, 단위 테스트, 빌드(타입 검사 포함)를 돌린다. 권한은 `contents: read`뿐이다. 첫 실행(run 48762880335, 커밋 `b194ee2`)이 모든 단계 성공했다. 브라우저 테스트는 CI에 넣지 않았다.
- GitHub 주제어: clock, focus-timer, macos, pomodoro, pwa, safari, typescript, vite.

## 변경 파일

- 소스: `scripts/update-local.mjs`
- 테스트: `tests/update-local.test.ts`(신규)
- 설정: `package.json`, `package-lock.json`(루트 항목), `.gitignore`
- 문서: `README.md`(Node 버전 26.14.0으로 정정, 버전 고정 안내, 정적 업데이트 설명, 파일 구조), 이 문서, `SHA256SUMS`
- 기록: `verification/deploys/`(신규), `verification/maintenance/`(신규)

## 최종 실행 결과

- 단위 테스트 71개 통과(`unit.log`). 이 중 신규 6개.
- TypeScript 검사, 프로덕션 빌드 통과(`typecheck.log`, `build.log`). 다시 빌드한 `dist`는 설치본과 같다.
- 앱 코드가 바뀌지 않아 브라우저 테스트는 다시 돌리지 않았다. 마지막 결과는 `CLOCK-OFFSET-VERIFICATION.md`의 98개 통과다.

## 미검증

- 실제 설치본에서 `serverCurrent: false` 경고가 나오는 경로. 설치된 `server.mjs`가 프로젝트와 같아서, 임시 폴더 단위 테스트로만 확인했다.
- 백업 정리(최근 5개)는 단위 테스트로만 확인했다. 실제 `.deploy-backups/`에는 아직 1개뿐이다.
