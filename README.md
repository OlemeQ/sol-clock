# Sol — 시계와 집중

**한국어** | [English](README.en.md) · [![CI](https://github.com/OlemeQ/sol-clock/actions/workflows/ci.yml/badge.svg)](https://github.com/OlemeQ/sol-clock/actions/workflows/ci.yml)

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/images/screenshot-light.png">
  <img alt="왼쪽에 현재 시각과 날짜, 오른쪽에 집중 타이머와 오늘의 기록이 나오는 Sol 화면" src="docs/images/screenshot-dark.png">
</picture>

macOS Safari 우선의 전체화면 디지털 시계·뽀모도로입니다. TypeScript + Vite + HTML/CSS만 사용하며 브라우저 런타임 외부 의존성과 외부 시간 API가 없습니다. 로컬 정적 서버만 사용합니다.

## MacBook 로컬 실행 — 기본 사용 방식

**일상적인 실행은 Safari Dock 아이콘 한 번으로 합니다.** 외부 호스팅·도메인·HTTPS 인증서·인터넷 연결이 필요 없습니다. 로컬 서버는 `dist/`만 읽어 `http://127.0.0.1:4173/`에서 제공합니다. API나 데이터베이스가 있는 백엔드는 없습니다.

### 받기

두 가지 중 하나로 받습니다.

- **빌드된 ZIP (권장, 개발 도구 불필요):** [최신 Release](https://github.com/OlemeQ/sol-clock/releases/latest)에서 `sol-clock.zip`을 받아 압축을 풉니다. 빌드된 `dist/`가 들어 있어 `npm ci`나 빌드가 필요 없습니다.
- **소스 (git clone 또는 GitHub의 Code → Download ZIP):** 빌드된 `dist/`가 없습니다. 압축을 푼 폴더나 clone한 폴더에서 먼저 빌드합니다.
  ```sh
  git clone https://github.com/OlemeQ/sol-clock.git
  cd sol-clock
  npm ci
  npm run build
  ```
  빌드 없이 설치하면 설치 스크립트가 "빌드된 앱(dist)이 없습니다"와 위 명령을 안내하고 멈춥니다.

### 최초 한 번 설정

1. Node.js 20.19+ 또는 22.12+가 필요합니다. 빌드된 ZIP을 쓰더라도 로컬 서버가 Node로 실행되므로 필요합니다. 없으면 [Homebrew](https://brew.sh)로 `brew install node`를 실행하거나 [nodejs.org](https://nodejs.org)의 macOS 설치 파일을 씁니다. 터미널에서 `node -v`로 버전을 확인할 수 있습니다.
2. Finder에서 **macos/설치.command**를 더블클릭합니다. 사용자 LaunchAgent를 등록하고 서버를 바로 실행한 뒤 Safari를 엽니다. 관리자 권한은 필요 없습니다. 터미널에서는 프로젝트 폴더에서 `npm run service -- install`로 같은 일을 합니다.
   - 브라우저로 받은 ZIP의 `.command`는 서명되지 않은 스크립트라 macOS가 열기를 막을 수 있습니다. 그럴 때는 **시스템 설정 → 개인정보 보호 및 보안**의 아래쪽에 나오는 **그래도 열기**를 누르거나, 위 터미널 명령으로 설치합니다.
3. Safari에서 `http://127.0.0.1:4173/`와 **오프라인 준비됨**을 확인합니다. **파일 → Dock에 추가**를 선택하고 이름을 `Sol Clock`으로 저장합니다. [Apple 공식 안내](https://support.apple.com/en-gb/104996)
4. Dock 앱을 직접 열어 오프라인 준비됨을 한 번 더 확인합니다. 이후에는 로그인 시 서버가 자동 실행되고, 시계가 필요할 때 Dock의 Sol Clock을 누르면 됩니다. 앱 창을 로그인마다 자동으로 여는 설정은 추가하지 않습니다.

설치 파일은 빌드와 서버 스크립트를 아래로 복사합니다. 작업 폴더를 이동해도 이미 설치된 서버는 이 복사본을 사용합니다.

| 항목 | 위치 |
|---|---|
| 자동 실행 설정 | `~/Library/LaunchAgents/com.local.sol-clock.plist` |
| 실행용 정적 파일과 서버 | `~/Library/Application Support/Sol Clock/` |
| 실행 로그 | `~/Library/Logs/Sol Clock/server.log` |
| 오류 로그 | `~/Library/Logs/Sol Clock/server.error.log` |
| 제공된 설정 예시 | `macos/com.local.sol-clock.plist` (`YOUR_NAME`은 실제 사용자 폴더 이름. 실제 설정은 `npm run service -- install`이 만듭니다) |

`launchd`의 RunAtLoad/KeepAlive를 사용합니다. 서버가 비정상 종료되면 다시 실행하고, 반복 실패에는 30초 간격 제한을 둡니다. 설정은 사용자 로그인 세션에만 적용됩니다. 실행 파일을 Documents 밖에 복사해 백그라운드 프로세스의 Documents 접근 권한 문제를 피합니다. Node 실행 경로는 Homebrew의 안정된 `/opt/homebrew/bin/node` 경로를 사용하며 실제 Homebrew/Node 설치를 제거하면 다시 설정해야 합니다. 다른 Mac은 설치 스크립트가 경로를 다시 생성합니다. [Apple launchd 안내](https://developer.apple.com/library/archive/documentation/MacOSX/Conceptual/BPSystemStartup/Chapters/CreatingLaunchdJobs.html)

### 종료·재시작·자동 실행 해제·완전 삭제

Finder에서 **macos/서버관리.command**를 더블클릭하고 번호를 선택합니다.

| 번호 | 동작 | 다음 로그인 |
|---|---|---|
| 1 | 서버 시작 | 자동 실행 유지 |
| 2 | 현재 서버 종료 | 다시 자동 실행 |
| 3 | 서버 재시작 | 자동 실행 유지 |
| 4 | 상태·HTTP 응답 확인 | 변경 없음 |
| 5 | 서버 종료 및 로그인 자동 실행 해제 | 자동 실행 안 함 |

자동 실행 해제는 LaunchAgent만 제거합니다. 브라우저의 집중 기록·설정과 설치 복사본·로그는 삭제하지 않습니다. 다시 등록하려면 설치.command를 누릅니다. `KeepAlive`가 있으므로 프로세스를 강제 종료하는 대신 관리 메뉴의 종료를 사용하세요.

완전히 지우려면 아래 순서로 합니다. Dock 앱을 지우면 그 안의 공부 기록도 함께 사라지므로, 남기려면 먼저 공부 기록 창(H)에서 **기록 내보내기**를 합니다.

1. 서버관리.command에서 **5**를 고르거나 `npm run service -- uninstall`을 실행합니다.
2. 설치 복사본과 로그를 지웁니다.
   ```sh
   rm -rf "$HOME/Library/Application Support/Sol Clock" "$HOME/Library/Logs/Sol Clock"
   ```
3. Dock에서 Sol Clock을 빼고, Finder에서 `~/Applications/Sol Clock.app`을 휴지통으로 옮깁니다.
4. 프로젝트 폴더를 지웁니다.

개발자가 터미널에서 사용할 때는 프로젝트 루트에서 아래 명령으로 같은 작업을 할 수 있습니다.

```sh
npm run service -- install    # 설치/빌드 복사/로그인 자동 실행 등록 + 즉시 시작
npm run service -- stop       # 현재 서버만 종료
npm run service -- start      # 등록된 서버 시작
npm run service -- restart    # 재시작
npm run service -- status     # launchd 및 실제 HTTP 응답 확인
npm run service -- uninstall  # 현재 종료 + 로그인 자동 실행 해제, 기록 보존
```

직접 launchctl로 관리할 수도 있습니다(설치 후).

```sh
launchctl print "gui/$(id -u)/com.local.sol-clock"
launchctl bootout "gui/$(id -u)/com.local.sol-clock"
launchctl bootstrap "gui/$(id -u)" "$HOME/Library/LaunchAgents/com.local.sol-clock.plist"
# 재시작은 위 bootout 후 bootstrap을 사용합니다.
```

### 개발·빌드 갱신

개발 도구 버전은 `package.json`에 정확한 버전으로 고정되어 있습니다(vite 8.3.5, vitest 5.0.5, typescript 7.0.2, @playwright/test 1.64.1, @types/node 26.6.6, prettier 3.10.2). 올릴 때는 버전을 직접 바꾸고 테스트를 다시 돌리세요.

```sh
npm ci
npm run dev                  # 개발 전용; SW 등록 안 함
npm run build                # 타입 검사 + dist + SW 생성
npm run service -- install   # 재설치가 필요한 경우에만 사용; 서버를 재시작함
npm test
npm run format               # Prettier로 코드 정리(format:check는 검사만)
npx playwright install webkit chromium
npm run test:browser          # 프로젝트 dist를 전용 포트 4175로 띄워 검증(설치된 4173 서버와 무관)
```

GitHub에 push하거나 PR을 열면 GitHub Actions가 코드 형식 검사·단위 테스트·빌드(타입 검사 포함)를 자동으로 돌립니다(`.github/workflows/ci.yml`). 브라우저 테스트는 로컬에서만 돌립니다.

이미 설치된 서버의 화면만 갱신할 때는 서비스 재설치가 필요 없습니다. 이번 업데이트는 `dist`의 새 자산 → `index.html` → `sw.js` 순서로 파일을 원자적으로 교체했고 기존 해시 자산을 남겨 열려 있던 페이지도 계속 실행되게 했습니다. 서버·LaunchAgent는 그대로 유지했습니다. 반영 후 진행 중인 타이머가 없을 때 Dock 앱을 완전히 종료하고 다시 여세요. 최신 검증 범위는 [docs/UNIFIED-VERIFICATION.md](docs/UNIFIED-VERIFICATION.md)를 참고하세요.

자동 실행을 사용하지 않고 임시 실행할 때는 `npm start`입니다. 기본 주소는 동일합니다. 이미 자동 서버가 실행 중이면 포트 충돌로 종료되므로 먼저 관리 메뉴로 중지하세요. `npm run preview`는 개발 검토용으로만 남깁니다.

## 사용

- 기본값: 집중 50분, 휴식 10분, 일일 목표 12회(600분). 설정에서 변경할 수 있습니다.
- 항상 왼쪽 현재 시각·날짜, 오른쪽 타이머·상태·기록·조작을 함께 표시합니다. 충분히 넓은 창에서는 좌우 50:50, 폭 800px 이하에서는 위아래로 배치합니다.
- Space: 시작·일시정지·재개 / F: 전체화면 / S: 설정 / H: 공부 기록 / R: 초기화 / Esc: 대화상자 닫기.
- 문자 단축키는 `KeyboardEvent.code`의 물리 키 위치를 사용합니다. 실제 조합 중(`isComposing`), 반복 키, 입력·편집 요소에 포커스가 있으면 단축키를 처리하지 않습니다. ⌘·⌃·⌥ 조합은 브라우저에 맡깁니다. 버튼에 포커스가 있으면 Space는 해당 버튼을 누릅니다.
- 자동 순환은 기본 ON입니다. 최초 시작 후 집중 → 휴식 → 집중을 계속 반복하며 일일 목표 달성 후에도 유지됩니다. OFF에서는 다음 구간을 대기합니다. 변경은 현재 구간 종료부터 적용됩니다.
- 설정 변경 시 진행 중·일시정지 중인 구간의 길이는 유지됩니다. 다음 구간부터 새 길이를 적용합니다.
- 완료한 집중만 기록하며 취소·일시정지는 포함하지 않습니다. 일별 기록은 오른쪽 타이머 아래에서 펼쳐 봅니다.
- 공부 기록(H, 오른쪽 위 격자 아이콘): 최근 12주를 월→일 달력 칸으로 보여 줍니다. 칸 색은 그날 집중시간이 하루 목표에 얼마나 가까운지(없음·25% 미만·50% 미만·100% 미만·목표 달성)를 나타냅니다. 위에는 12주 집중 시간·공부한 날·연속 일수가 나오고, 칸을 누르면 그날 완료한 회차의 완료 시각과 길이가 나옵니다.
- 기록 내보내기·가져오기: 공부 기록 창에서 JSON 파일로 내보냅니다(`sol-clock-records-<서울 날짜>.json`, 다운로드 폴더). 가져오기는 내보낸 파일이나 `sol-clock-v1` 저장 문서 전체를 받고, 저장할 때와 같은 규칙으로 검사합니다. 기존 기록에 더하기만 하며 같은 회차 ID는 건너뜁니다. 설정과 진행 중인 타이머는 가져오지 않습니다. Safari Dock 앱은 Safari와 저장소가 분리되어 있으므로, 앱을 다시 만들거나 다른 브라우저로 옮길 때 이 파일을 씁니다.
- 백업 알림: 기록을 한 번도 내보내지 않았거나 마지막으로 내보낸 지 7일(서울 날짜 기준)이 지나면, 오른쪽 위 공부 기록 아이콘에 점이 붙고 공부 기록 창에 안내가 나옵니다. 내보내기를 누른 시각을 저장 문서의 `lastExportAt`에 남깁니다. 실제로 파일을 저장했는지는 웹에서 확인할 수 없으므로 누른 시각을 기준으로 합니다.
- 화면 꺼짐 방지: 타이머(집중·휴식)가 실행 중이고 창이 보이는 동안 Screen Wake Lock으로 화면이 잠들지 않게 합니다. 일시정지·초기화·창 가림 시 풀고, 창으로 돌아오면 다시 요청합니다. 브라우저가 거절하면 1분 뒤에 다시 시도하며 앱 동작에는 영향이 없습니다.
- 하루 목표: 완료한 집중으로 오늘 집중시간이 목표(집중 길이 × 목표 회차)에 처음 닿으면 "오늘 목표 10시간을 채웠습니다."를 한 번 알립니다. 기록 가져오기로 채운 경우에는 알리지 않습니다. 공부 기록 달력에서는 목표를 채운 날의 칸에 테두리를 두르고 "목표 달성" 일수를 보여 줍니다.
- 컨트롤은 입력 없이 4초가 지나면 숨깁니다. 마우스 이동·키보드·포커스 이동으로 다시 표시합니다. 키보드 포커스가 있는 컨트롤은 숨기지 않습니다.
- 화면 알림과 알림음을 사용합니다. OS 알림 권한을 요청하지 않습니다. 알림음은 신규 사용자 기본 ON이며 기존 저장값을 유지합니다. 집중 종료는 실제 전자시계 녹음 비프 2회, 휴식 종료는 같은 비프 3회입니다(220ms 간격). CC0 음원은 로컬 빌드·오프라인 캐시에 포함됩니다. 설정에서 ON/OFF와 각각 미리 듣기를 제공합니다. 시작·미리 듣기에서 오디오를 활성화합니다. 브라우저·기기 음소거 및 백그라운드 오디오 제한은 남습니다.

## 시간과 기록의 처리

`src/clock.ts`는 매 갱신마다 `Date.now()`를 읽고 Asia/Seoul로 표시합니다. 다음 초 경계까지의 지연을 매번 새로 계산하므로 콜백 지연을 누적하지 않습니다. 뽀모도로 표시는 누적 경과시간의 다음 정수 초에 갱신합니다. 단일 `setTimeout`이 두 경계 중 더 이른 시점에 실행되며, 렌더링 중 경계를 넘으면 즉시 따라잡습니다. `Math.ceil()`과 실제 완료 판정은 유지합니다. 프레임 반복 갱신은 없습니다.

타이머는 `performance.now()` 경과를 누적합니다. `Date.now()`와 비교해 2초 초과 불일치 또는 120초 초과 콜백 공백을 감지하면 확인창을 띄웁니다. 일반적인 백그라운드 실행은 계속 계산합니다. 긴 공백은 잠자기와 구분할 수 없으므로 **확인된 시간 유지 / 경과시간 포함** 중 직접 선택합니다. 포함 후에도 자동으로 다시 시작하지 않습니다.

실행 중인 상태를 새로 열면 항상 한 번 확인합니다. 확인 전까지 완료 회차를 확정하지 않습니다. 확인된 시간은 보존하며, 불확실한 시간을 포함해 완료하면 **확인한 날짜**로 기록합니다. 정상 실행에서는 콜백 지연을 빼서 실제 종료 시각의 서울 날짜로 기록합니다.

설정·타이머·완료 기록을 `sol-clock-v1` 키의 한 JSON 문서로 저장합니다. 완료 기록 추가와 다음 구간 전환을 한 `localStorage.setItem`으로 처리하고 회차 ID로 중복을 막습니다. 실행 중에는 15초마다, 상태 조작·화면 비활성화·종료 시에도 저장합니다. 비정상 종료에서 마지막 체크포인트 이후 시간은 복구 확인 대상입니다.

저장 실패 시 조작과 완료 확정을 멈추고 재시도 버튼을 표시합니다. 실행 중이던 타이머는 재시도 후 "저장하지 못한 동안 타이머를 멈춰 두었습니다" 확인창으로 그 사이 시간을 포함할지 묻습니다. 잘못된 기존 데이터는 자동 초기화하거나 덮어쓰지 않습니다. Web Locks로 한 창만 쓰기를 허용하며, 다른 창에서는 시계만 표시합니다. Web Locks가 없는 브라우저는 시간만 표시하며 타이머 조작과 저장을 허용하지 않습니다.

표준시 오차 표시: 로컬 서버가 macOS 기본 도구 `/usr/bin/sntp -t 5 time.apple.com`으로 조회만 하고, 결과를 `/clock-offset`(읽기 전용 JSON)으로 제공합니다. 서버 시작 때 한 번 재고, 그 뒤에는 앱이 물었을 때 마지막 측정이 10분(실패 뒤에는 1분)보다 오래됐을 때만 다시 잽니다. 앱 창이 없거나 가려져 있으면 아무것도 재지 않습니다. 앱은 창이 보이는 동안 5분마다, 그리고 창으로 돌아올 때 이 값을 읽어(응답 대기 최대 20초) 하단에 `표준시 대비 17ms 늦음 (±39ms)`처럼 표시합니다. **표시 시각은 보정하지 않으며** 시스템 시각도 바꾸지 않습니다. 오차가 ±1초를 넘으면 강조 표시와 함께 macOS 날짜 및 시간 설정을 확인하라는 알림을 한 번 띄웁니다. 서버에 연결할 수 없거나 측정에 실패하면 `표준시 오차 측정 불가`로 표시하고, 30분 넘게 새 측정이 없으면 측정 시점을 함께 표시합니다. 서버 스크립트가 바뀌면 반영에는 `npm run service -- install`이 필요합니다. 검증: [docs/CLOCK-OFFSET-VERIFICATION.md](docs/CLOCK-OFFSET-VERIFICATION.md), 요청 시 측정으로 바꾼 내용은 [docs/SMALL-FIXES-VERIFICATION.md](docs/SMALL-FIXES-VERIFICATION.md).

## Safari Dock 앱과 오프라인 캐시

`http://127.0.0.1`은 루프백 보안 컨텍스트로 취급되므로 이 용도에 HTTPS 인증서가 필요하지 않습니다. 이 Mac의 루프백에서만 수신하며 외부 기기나 LAN에 공개하지 않습니다. 서버 실행에도 인터넷이나 npm 패키지 다운로드가 필요 없습니다. [보안 컨텍스트 기준](https://www.w3.org/TR/secure-contexts/)

주소를 `localhost`나 다른 포트로 바꾸지 마세요. 브라우저 저장소는 주소별이므로 `127.0.0.1:4173`의 기록이 다른 주소로 자동 이전되지 않습니다. Dock 앱과 Safari 탭도 저장소·캐시를 공유한다고 가정하지 않으며 기존 Safari 기록의 자동 이전을 보장하지 않습니다.

PWA Manifest와 Service Worker의 오프라인 동작을 유지합니다. Manifest의 아이콘은 SVG와 동일한 둥근 모서리 PNG이며 일반 아이콘(`any`)으로 선언합니다. 버전별 캐시가 정적 파일을 보관하며 외부 CDN·폰트·음원을 사용하지 않습니다. 열려 있는 앱은 사용하던 코드를 계속 실행할 수 있습니다. 타이머가 끝난 후 사용자가 평소처럼 **같은 주소의 앱/탭을 모두 닫고 다시 열면** 새 SW가 활성화됩니다. 강제 새로고침·캐시 초기화·재설치는 필요 없습니다.

**서버 종료 상태의 재실행**: 이 Mac의 Safari 27.2에서 Dock 앱을 완전히 종료하고 로컬 서버도 종료한 뒤 다시 열어 시계·날짜·뽀모도로 화면이 캐시에서 실행되는 것을 실제 확인했습니다. 이 결과는 오프라인 준비를 끝낸 현재 앱의 캐시에 한정됩니다. 상세 범위는 `docs/LOCAL-VERIFICATION.md`에 기록합니다. 캐시가 없거나 사이트 데이터를 삭제한 경우에는 서버가 필요합니다. 기본 운영은 launchd 서버가 켜져 있는 상태이며, 캐시만으로 영구 독립 실행된다고 가정하지 않습니다. `file://` 실행은 지원하지 않습니다. 인터넷이 끊겨도 로컬 서버에는 접속할 수 있습니다.

웹 Fullscreen API는 사용자 클릭/키 입력에서만 요청합니다. 미지원·거부 시 안내를 표시하고 macOS 초록색 창 버튼 또는 ⌃⌘F를 제시합니다. OS 전체화면 상태와 웹 API 상태는 다를 수 있습니다.


### 아이콘 개발·Dock 반영

설정 버튼은 기존 크기·색상·접근성·S 동작을 유지하는 세 줄 슬라이더 SVG입니다. 앱 아이콘은 기존 어두운 배경·연녹색 시계 디자인을 유지하며 `public/icon.svg`를 유일한 원본으로 사용합니다. `node scripts/generate-icons.mjs`는 기존 Playwright Chromium에서 4배 해상도로 그린 후 축소하여 192/512px PNG를 만듭니다. 개발 시 Chromium이 없다면 `npx playwright install chromium`이 필요합니다. 추가 패키지나 앱 실행 시의 의존성은 없습니다. 일반 빌드는 이미 생성된 PNG를 포함하므로 아이콘 재생성이 필요 없습니다.

웹 favicon·SW 캐시와 기존 Dock 앱의 아이콘은 별도입니다. 이 Mac에서는 **Sol Clock 메뉴 → 설정 → 일반 → 아이콘**에서 새 `public/icon-512.png`를 선택해 공식 경로로 적용했습니다. 설치된 아이콘 리소스 변경은 확인했으며 실제 Dock 막대의 새 픽셀 표시는 미검증입니다. 앱 삭제·재설치나 사이트 데이터 삭제는 하지 않았습니다. 다른 설치본에서도 같은 방법을 사용할 수 있습니다. [Apple의 웹 앱 아이콘 설정 안내](https://support.apple.com/en-in/guide/safari/ibrwcb937bc5/27.0/mac/27)

## 파일 구조

```text
index.html                 화면과 대화상자
src/clock.ts               시스템 시각·서울 날짜·초 경계·시간 형식
src/timer.ts               경과시간·상태 전환·회차 기록
src/storage.ts             저장 문서 검증·읽기·원자적 쓰기
src/main.ts                UI·이벤트·저장 조정·전체화면·오디오
src/offset.ts              표준시 오차 표시 문구(표시 전용, 보정 없음)
src/records.ts             기록 내보내기·가져오기·12주 달력 계산
src/style.css              반응형 다크/라이트 화면
public/                    PWA Manifest·로컬 아이콘
scripts/build-sw.mjs        실제 dist에서 캐시 목록·SW 생성
scripts/measure-clock.mjs   개발용 WebKit DOM/rAF 지연 측정
scripts/generate-icons.mjs  기존 Playwright로 SVG 원본에서 PNG 재생성
tests/                    단위·프로덕션 브라우저 테스트
dist/                     바로 정적 호스팅할 프로덕션 산출물
macos/                     더블클릭 설치·관리 + LaunchAgent 설정 예시
scripts/local-server.mjs    127.0.0.1 전용 정적 파일 서버 + sntp 오차 보고
scripts/local-service.mjs   macOS 사용자 launchd 설치·시작·종료·재시작
scripts/update-local.mjs    설치된 dist만 갱신 + HTTP 일치 확인(배포마다 기록 따로)
scripts/redact-paths.mjs    검증 기록의 이 Mac 절대경로를 상대경로·~로 바꿈
AGENTS.md                  AI 코딩 도구용 안내(명령·지켜야 할 규칙)
README.en.md               영어 요약 README
verification/deploys/      update-local 실행 기록(실행 시각별 JSON)
.deploy-backups/           update-local 직전 설치본 백업(최근 5개, git·ZIP 제외)
docs/SMALL-FIXES-VERIFICATION.md 요청 시 오차 측정·숨김 중 조회 중지·Prettier 도입 검증
docs/DAILY-AIDS-VERIFICATION.md 백업 알림·화면 꺼짐 방지·하루 목표 표시 검증
docs/STORAGE-RETRY-VERIFICATION.md 저장 재시도 확인창 문구 수정 검증
docs/RECORDS-VERIFICATION.md    공부 기록 보기·내보내기·가져오기 검증
docs/MAINTENANCE-VERIFICATION.md 배포 기록 분리·의존성 고정·git 도입 검증
docs/CLOCK-OFFSET-VERIFICATION.md 표준시 오차 표시·서비스 재시작 수정 검증
docs/UNIFIED-VERIFICATION.md    통합 화면·호환성·아이콘·안전한 배포 검증
docs/UI-TIMING-VERIFICATION.md  이전 분할 화면·단축키·초 경계 검증
docs/LOCAL-VERIFICATION.md      이전 로컬 실행 전환 검증
docs/VERIFICATION.md       초기 기능·시간 정확성 측정 기록
REQUIREMENTS.ko.md          받은 원문 명세
```

클래스·저장소 계층·상태관리 프레임워크는 사용하지 않습니다. 저장 형식 검증은 외부 입력 경계에만 두었습니다. 화면 모드 선택과 전환 코드를 제거했습니다. 저장 문서의 `mode`는 v1 호환용으로 값을 보존하지만 화면에는 사용하지 않습니다. 기존 시간 엔진·초 경계 스케줄러·저장·복구·서버 구성을 유지합니다. 최신 결과와 미검증 항목은 docs/UNIFIED-VERIFICATION.md, 이전 로컬 실행 결과는 docs/LOCAL-VERIFICATION.md, 초기 시간 정확성 측정은 docs/VERIFICATION.md를 확인하세요.

자동 전환은 실제 종료 시각을 기준으로 콜백 지연을 다음 구간에 반영합니다. 한 콜백이 여러 경계를 지나면 가장 최근 전환의 차임만 재생합니다. 잠자기 중 정확한 시각의 재생은 보장하지 않습니다.

정적 파일만 업데이트할 때: `npm run build && node scripts/update-local.mjs`. 기존 서버·LaunchAgent를 유지하며 HTTP 빌드 일치를 확인합니다. 실행할 때마다 직전 설치본을 `.deploy-backups/<시각>/`에 백업하고(최근 5개 유지), 확인 결과를 `verification/deploys/<시각>.json`에 새로 씁니다. 이전 기록은 덮어쓰지 않습니다. 이 명령은 `dist`만 갱신하므로, 설치된 `server.mjs`가 `scripts/local-server.mjs`와 다르면 경고를 내고 기록에 `serverCurrent: false`를 남깁니다. 그때는 `npm run service -- install`로 서버를 반영하세요. 검증 내용: [docs/MAINTENANCE-VERIFICATION.md](docs/MAINTENANCE-VERIFICATION.md).

알림음 출처: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). 전자시계 비프 적용 검증: [docs/WATCH-BEEP-VERIFICATION.md](docs/WATCH-BEEP-VERIFICATION.md).

## 라이선스

코드와 문서는 [MIT 라이선스](LICENSE)입니다. 집중 종료 알림음(`src/assets/watch-beep.wav`)은 BigSoundBank의 CC0 녹음을 잘라 만든 파일이며, 출처와 가공 내용은 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)에 있습니다. 빌드한 JS에 Vite가 넣는 짧은 보조 코드(MIT)의 고지도 같은 파일에 있습니다.
