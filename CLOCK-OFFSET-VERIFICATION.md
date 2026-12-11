# 표준시 오차 표시·서비스 재시작 수정 — 2026-12-11

증거: `verification/clock-offset/`. 이 문서의 시각은 모두 KST다.

## 1. 표준시 오차 표시

### 범위

macOS 시스템 시각이 외부 표준시와 얼마나 다른지 화면 하단에 **표시만** 한다. 표시 시각·뽀모도로 경과시간·완료 기록에는 적용하지 않고, 시스템 시각도 바꾸지 않는다.

`REQUIREMENTS.ko.md` 2.2가 제외한 "앱 내부의 직접적인 NTP 서버 통신"과 "외부 HTTPS 시간 API"는 여전히 없다. 측정은 4.1이 요구한 대로 앱 밖의 별도 도구(macOS 기본 `sntp`)가 한다. 앱은 같은 기기의 로컬 서버가 측정해 둔 결과만 읽는다.

### 구현

- **측정** (`scripts/local-server.mjs`): 서버 시작 시와 이후 10분마다 `/usr/bin/sntp -t 5 time.apple.com`을 셸 없이 `execFile`로 실행한다(15초 제한). 마지막 성공값을 보관하고, 이후 측정이 실패해도 그 값을 유지한 채 `lastError`만 갱신한다.
- **제공**: `GET`/`HEAD /clock-offset`이 `{ latest, lastError }` JSON을 `Cache-Control: no-store`로 응답한다. 첫 측정 성공 전에는 503을 준다. 기존 loopback Host 검사와 읽기 전용 메서드 제한을 통과한 요청만 처리한다. 모니터 없이 만든 서버(`createStaticServer(dir)`)에는 이 경로가 없고 404를 준다.
- **부호**: sntp의 offset은 "NTP 시각 − 시스템 시각"이다. 양수면 Mac이 늦고, 음수면 빠르다.
- **표시** (`src/offset.ts`, `src/main.ts`): 앱이 시작할 때, 5분마다, 창으로 돌아올 때 조회한다. 하단 시스템 시각 옆에 `표준시 대비 13ms 늦음 (±33ms)` 형식으로 보여 준다. 툴팁에는 기준 서버, 측정 시각, "표시 시각은 보정하지 않습니다"가 나온다.
  - 1초 이상이면 `1.4초`처럼 초 단위로 바꾼다.
  - 마지막 측정이 30분보다 오래되면 `· n분 전 측정`을 붙인다.
  - 연결에 실패하거나 형식이 맞지 않으면 `표준시 오차 측정 불가`로 표시한다.
  - JSON이 아닌 응답(Vite dev·preview 서버)에서는 숨긴다.
- **경고**: |오차|가 1초를 넘으면 문구를 굵게 강조하고, macOS 날짜 및 시간 설정을 확인하라는 알림을 한 번 띄운다. 오차가 정상으로 돌아왔다가 다시 넘으면 그때 다시 알린다.
- **서비스 워커**: `/clock-offset`은 캐시 목록에 없어 서비스 워커가 가로채지 않고 네트워크로 보낸다. `scripts/build-sw.mjs`는 바꾸지 않았다.

### 실측

| 항목 | 값 | 근거 |
|---|---|---|
| sntp 직접 실행 3회 (12:18경) | +23.757ms ±50.743, +19.132ms ±46.779, +21.746ms ±52.510 | `sntp-raw.txt` |
| 설치된 서버의 `/clock-offset` (12:17:35 측정) | +13ms ±33ms, HTTP 200, `application/json`, `no-store` | `endpoint-response.json`, `endpoint-headers.txt` |
| 실제 화면 (WebKit, 설치 주소) | `표준시 대비 13ms 늦음 (±33ms)` | `real-measurement.png`, `real-measurement-footer.png` |
| 경고 화면 (WebKit, −1430ms로 가정한 응답) | 강조 문구와 알림 표시, 시계는 보정 없이 시스템 시각 그대로 | `simulated-warning.png` |

이번 표본은 모두 4.1의 권장 목표 ±100ms 안에 있다. 네트워크 비대칭은 sntp가 보고한 불확실성 이상으로 제거하지 않았다.

캡처할 때는 응답을 가로채려고 서비스 워커를 껐다. 그래서 두 스크린샷 하단에 `오프라인 준비 실패 · 온라인 사용 중`이 보이는데, 실제 설치 앱의 상태가 아니다.

## 2. 설치·재시작 실패 수정

### 현상

2026-12-11 12:05경 오차 표시 기능을 반영하려고 `npm run service -- install`을 실행했다. 스크립트는 "서버 시작을 확인하지 못했습니다"로 끝났다. 직후 LaunchAgent는 로드되지 않았고 127.0.0.1:4173은 응답하지 않았으며, 로그 파일도 생기지 않았다. 같은 plist로 `launchctl bootstrap`을 직접 실행해 복구했다.

### 원인

`launchctl bootout`은 성공을 반환한 뒤에도 launchd가 잠시 작업을 목록에 남겨 둔다. 이전 `stop()`은 bootout만 호출하고 기다리지 않았다. 이어지는 `start()`가 그 틈에 작업을 "로드됨"으로 판단하면 bootstrap을 건너뛰고 기존 프로세스를 35초 기다린다. 그 사이 기존 작업은 완전히 내려가므로 서버도 로그인 자동 실행도 남지 않는다.

| 측정 | 결과 | 근거 |
|---|---|---|
| 조사 중 (12:07경) 3회 | 3회 모두 bootout 반환 후 `print`가 1회 "로드됨" (~20ms) | 세션 기록 |
| 증거 수집 (12:17) 5회 | 1회에서 2회 연속 "로드됨" (8.6ms), 나머지 4회는 즉시 사라짐 | `bootout-race.json` |

간헐적으로 일어나는 경쟁 조건이다. 수정 전 코드로 실패를 매번 재현하지는 못했고, 같은 상태는 가짜 `launchctl` 단위 테스트로 재현했다.

### 수정 (`scripts/local-service.mjs`)

- `stopJob()`: bootout 뒤 `launchctl print`가 작업을 찾지 못할 때까지 50ms 간격으로 최대 10초 기다린다. 끝내 남아 있으면 성공으로 넘기지 않고 오류를 낸다.
- bootout이 오류를 돌려줘도 작업이 이미 사라졌다면 정상으로 처리한다. 종료 중이던 작업이 bootout과 겹치는 경우다.
- `freePort()`: 포트 4173이 사용 중이면 바로 실패하지 않고 최대 3초 다시 확인한다. 이전 프로세스가 소켓을 닫는 중일 수 있기 때문이다.
- `install`·`stop`·`restart`·`uninstall`이 모두 `await stop()`을 쓴다. `macos/설치.command`와 `macos/서버관리.command`는 같은 스크립트를 호출하므로 함께 고쳐진다.

LaunchAgent plist의 생성 함수와 인자는 바꾸지 않았다.

### 결과 (`service-lifecycle.json`)

| 동작 | 횟수 | 종료 코드 | 소요 | 결과 |
|---|---|---|---|---|
| install | 3 | 모두 0 | 0.22~0.33초 | 매번 새 PID, HTTP 200 |
| restart | 3 | 모두 0 | 0.21초 | 매번 새 PID, HTTP 200 |
| stop → start | 1 | 0, 0 | 0.08초, 0.20초 | 종료 시 연결 거부, 시작 후 HTTP 200 |
| status | 1 | 0 | 0.10초 | PID 유지, HTTP 200 |

서버 스크립트(`server.mjs`)가 바뀐 경우에는 `npm run service -- install`로 반영해야 한다. `scripts/update-local.mjs`는 `dist`만 갱신한다.

## 변경 파일

- 소스: `scripts/local-server.mjs`, `scripts/local-service.mjs`, `src/offset.ts`(신규), `src/main.ts`, `src/style.css`, `index.html`
- 테스트: `tests/offset.test.ts`(신규), `tests/local-server.test.ts`, `tests/browser/clock-offset.spec.ts`(신규)
- 문서: `README.md`, 이 문서, `SHA256SUMS`
- 생성물: `dist/`

## 최종 실행 결과

- 단위 테스트 65개 통과 (`unit.log`). 이 중 신규는 오차 문구 4개, sntp 파싱·`/clock-offset` 응답 3개, `stopJob` 3개다.
- TypeScript 검사와 프로덕션 빌드 통과 (`typecheck.log`, `build.log`).
- WebKit·Chromium 전체 브라우저 테스트 98개 통과 (`browser.log`). 신규 8개는 4개 테스트를 두 엔진에서 돌린 것이다.
  - 정상 표시와 툴팁
  - 1초 초과 경고, 알림 1회, 표시 시각 무보정
  - 연결 실패 시 측정 불가 표시
  - 모니터 없는 서버에서 숨김
- 설치본 일치 (`installed-files.json`): `dist` 9개 파일과 `server.mjs`가 프로젝트와 바이트 단위로 같다.

## 미검증

- 사용자 Safari Dock 앱 화면. 열려 있던 Dock 창은 다시 열어야 새 화면이 반영된다. 위 화면 검증은 사용자 저장소와 분리된 Playwright WebKit에서 했다.
- 실제로 1초 넘게 어긋난 시스템 시계. 시스템 시각을 바꾸지 않았고, 경고 경로는 가정한 응답으로만 확인했다.
- 네트워크가 끊긴 상태에서 sntp가 실패하는 경로. 가짜 측정 함수를 쓴 단위 테스트로만 확인했다.
- 로그아웃 후 재로그인 시 자동 실행. plist 내용이 바뀌지 않아 기존 검증(`LOCAL-VERIFICATION.md`)을 유지한다.
