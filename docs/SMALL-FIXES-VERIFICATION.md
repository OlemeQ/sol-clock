# 남은 작은 항목 정리 — 2026-12-11

소스 검토 때 "작은 것들"로 남긴 항목을 정리했다. 증거 파일은 `verification/small-fixes/`에 있다.

| 항목 | 처리 |
|---|---|
| 저장 재시도 문구 | 앞서 고침(`STORAGE-RETRY-VERIFICATION.md`) |
| README의 Node 버전(26.10.0) | 앞서 26.14.0으로 고침(`MAINTENANCE-VERIFICATION.md`) |
| 앱을 안 써도 10분마다 sntp 실행 | 이번에 고침: 1절 |
| 오차 조회에 시간 제한 없음, 가려진 창에서도 조회 | 이번에 고침: 2절 |
| 포매터 없음, 파일마다 다른 형식 | 이번에 고침: 3절 |

## 1. 오차 측정을 요청 시에만 (`scripts/local-server.mjs`)

- 전에는 서버가 떠 있는 동안 앱 사용과 관계없이 10분마다 `sntp`를 실행했다(하루 약 144회).
- 이제 서버 시작 때 한 번 재고, 그 뒤에는 `/clock-offset` 요청이 왔을 때 마지막 시도가 10분(실패 뒤에는 1분)보다 오래됐을 때만 다시 잰다. 타이머는 없다.
- 측정 중에 들어온 요청들은 같은 측정 하나를 기다린다. 측정에 실패해도 마지막 성공값은 유지한다.
- 측정하는 동안 응답이 늦어질 수 있다(`sntp -t 5`, 실행 제한 15초).
- 단위 테스트(`tests/local-server.test.ts`, 신규 1개): 시작 시 1회, 10분 직전 요청은 측정 없음, 10분 지나면 동시 요청 2개가 측정 1회 공유, 실패 시 이전 값 유지와 1분 뒤 재시도.
- 실제 설치본(`endpoint.txt`): 재설치 후 1초 간격 요청 3번 모두 같은 `measuredAt`, 응답 1~2ms. 매 요청마다 다시 재지 않는다.

## 2. 앱의 오차 조회 (`src/main.ts`)

- 창이 가려져 있으면(`document.hidden`) 조회하지 않는다. 그러면 서버도 재지 않는다. 창으로 돌아오면 바로 조회한다.
- 요청에 20초 제한(`AbortSignal.timeout`)을 걸었다. 서버가 측정하느라 늦어져도 15초 안에 답하므로 여유가 있다. 제한을 넘으면 "표준시 오차 측정 불가"로 표시한다.
- 브라우저 테스트(`tests/browser/clock-offset.spec.ts`, 신규 1개 × 2엔진): 보일 때 1회 조회, 가린 채 16분 동안 0회, 다시 보이면 즉시 1회, 이후 5분마다 1회.

## 3. Prettier 도입

- `prettier` 3.10.2를 정확한 버전으로 추가하고(의존성 없음), 기본 설정(`.prettierrc.json`은 `{}`)을 썼다. 기존 코드 대부분이 이미 이 형식이었다.
- `npm run format`(정리), `npm run format:check`(검사만)를 추가했다.
- `.prettierignore`: 생성물(`dist/`, lock, `SHA256SUMS`), 검증 기록(`verification/`), 손으로 쓴 문서(`*.md`)는 건드리지 않는다.
- 27개 파일의 줄바꿈·들여쓰기만 바뀌었다. 같은 소스를 정리 전후로 빌드하면 JS·CSS·아이콘·음원은 바이트 단위로 같고, `index.html`(공백)과 그 해시를 쓰는 `sw.js`만 다르다(`dist-before-format.sha256`, `dist-after-format.sha256`). HTML 공백 변화는 화면에 영향이 없는 위치(태그 사이 줄바꿈)뿐이며, 전체 브라우저 테스트로 확인했다.

## 최종 실행 결과

- 단위 테스트 82개 통과(`unit.log`), TypeScript 검사·Prettier 검사·빌드 통과(`typecheck.log`, `format.log`, `build.log`).
- 기본 `npm run test:browser`로 브라우저 테스트 108개 통과(`browser.log`).
- 서버 스크립트가 바뀌어 `npm run service -- install`로 반영했다(`service-install.log`). 서버 PID 5973 → 53669, 설치된 `server.mjs`와 `dist`가 프로젝트와 같고, 페이지와 `/clock-offset` 모두 HTTP 200.

## 미검증

- 실제로 10분 넘게 쉬었다가 앱을 열 때 새로 재는 동작. 시간 흐름은 단위 테스트의 가짜 시계로만 확인했다.
- Safari Dock 앱 창을 가렸을 때의 조회 중지. 브라우저 테스트에서는 `document.hidden`을 흉내 냈다.
