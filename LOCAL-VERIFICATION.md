> 이전 단계의 검증 기록입니다. 현재 단일 통합 화면·아이콘·설치 반영 상태는 [UNIFIED-VERIFICATION.md](UNIFIED-VERIFICATION.md)를 확인하세요.

# 로컬 실행 전환 검증 — 2026-11-02, Asia/Seoul

기본 실행을 외부 호스팅에서 **Mac 한 대의 127.0.0.1 정적 서버 + 사용자 launchd + Safari Dock 앱**으로 전환했습니다. 현재 로그인 자동 실행을 등록했고 서버가 실행 중입니다. Dock에 **Sol Clock** 앱을 추가했습니다.

## 실제 설치 상태

- 주소: `http://127.0.0.1:4173/` (기존 origin 유지)
- LaunchAgent: `~/Library/LaunchAgents/com.local.sol-clock.plist`, `gui/501/com.local.sol-clock`
- 실행 파일: `/opt/homebrew/bin/node`, `~/Library/Application Support/Sol Clock/server.mjs`
- 정적 파일: `~/Library/Application Support/Sol Clock/dist/`
- 로그: `~/Library/Logs/Sol Clock/server.log`, `server.error.log`
- Safari Dock 앱: `~/Applications/Sol Clock.app`, 시작 주소 `http://127.0.0.1:4173/`

`plutil -lint` 통과, launchctl에서 running·runatload·keepalive 확인, `lsof`에서 **127.0.0.1:4173에만 LISTEN** 확인, 실제 HTTP 200 및 응답 PID와 launchd PID 일치 확인. 브라우저 기록은 설치 폴더에 복사하거나 초기화하지 않았습니다.

## 검증 결과

| 구분 | 방법·관측 | 판정 |
|---|---|---|
| 기존 앱 보존 | src 전체·public 전체·index.html 10개 파일 SHA-256 전후 동일. 시계·타이머·저장·UI·Manifest·SW 생성 로직 변경 없음 | 통과 |
| 설치 복사본 | 프로젝트 dist의 8개 파일과 설치된 dist 해시 일치 | 통과 |
| 단위 테스트 | 기존 38 + 로컬 정적 서버/설정 7 = **45/45**. 정적 파일, HEAD/MIME, loopback, 경로 이탈/외부 symlink, 쓰기 거부, Host 제한, XML 경로 escaping | 통과 |
| 프로덕션 브라우저 | WebKit 15 + Chromium 15 = **30/30**. 루트는 실제 정적 서버, 하위 경로는 검토용 Vite. 기존 기능·캐시 시험 유지 | 통과 |
| 타입·빌드 | tsc + Vite + SW 생성 | 통과 |
| 설정·관리 파일 | plist 문법, .command의 zsh 문법, 실제 Node 관리 명령 실행 | 통과 |
| 현재 종료 | bootout 후 PID 없음·TCP 수신 없음·HTTP 연결 실패. 약 0.086초 | 통과 |
| 시작 | bootstrap 후 관리 프로세스와 HTTP 확인. 약 0.219초 | 통과 |
| 수동 재시작 | 시작 직후 실행, PID 16570 → 16581, HTTP 정상. 약 0.337초 | 통과 |
| 비정상 종료 자동 복구 | 관리 프로세스에 SIGTERM, KeepAlive가 약 30.159초 후 PID 17242로 복구 | 통과 |
| Safari 로컬 열기 | 실제 Safari 27.2에서 시계·날짜·오프라인 준비됨 및 Dock에 추가 가능 확인 | 통과 |
| Dock 앱 최초 실행 | Sol Clock 앱 설치 후 서버 실행 상태에서 17:47:51 시계·날짜·오프라인 준비됨 확인 | 통과 |
| 서버 종료 후 Dock 앱 재실행 | 앱을 완전히 종료하여 실행 앱 목록에서 사라진 것을 확인. 서버 bootout, TCP 수신 없음·HTTP=000 확인 후 앱 새로 실행. 17:48:42 시계·날짜·오프라인 준비됨, 17:49:14 뽀모도로 화면 전환·50:00 표시 확인 | 통과 (현재 캐시 상태) |
| 실제 로그아웃/재부팅 후 로그인 | 현재 사용자 세션을 중단하지 않음. RunAtLoad 설정과 bootstrap은 검증했지만 실제 새 로그인은 하지 않음 | 미검증 |
| 캐시 삭제·OS 퇴거 후 서버 없이 실행 | 사이트 데이터 삭제는 하지 않음. 캐시가 없으면 서버가 필요함 | 미검증 |
| Finder에서 .command 직접 더블클릭 | 코드·문법 및 그 안의 관리 명령은 확인했지만 Finder 더블클릭 자체는 실행하지 않음 | 미검증 |

시간은 이 Mac에서 각 관리 명령 종료/HTTP 확인까지 실제 관측한 단일 표본이며 보장값이 아닙니다. 비정상 재실행은 30초 throttle이 적용될 수 있습니다. 정상 종료는 KeepAlive 재시작을 막도록 프로세스 kill 대신 bootout을 사용합니다.

## 수정·검토

- 첫 실기기 시험에서 `kickstart -k`가 시작 직후 30초 throttle을 기다려 15초 시험 한도를 넘는 문제를 재현했습니다. 수동 재시작을 bootout → bootstrap으로 바꾼 뒤 같은 조건에서 0.337초로 통과했습니다. 이미 로드된 서비스를 시작할 때는 불필요한 kickstart를 하지 않습니다.
- 별도 코드 검토에서 지적한 서버 소유 확인을 보강했습니다. HTTP의 PID와 launchd PID를 대조하므로 같은 정적 서버를 수동 실행한 프로세스를 관리 서비스로 오인하지 않습니다. 응답 PID 테스트의 실패 → 통과를 확인했습니다.
- 불필요한 저장소/상태 계층, 백엔드 API, HTTPS 인증서, 외부 호스팅, 런타임 npm 패키지를 추가하지 않았습니다. Node 기본 모듈로 정적 파일만 읽습니다.
- 일반 운영 상태로 서버를 다시 시작해 두었습니다. 서버가 꺼져도 현재 Dock 앱의 캐시에서는 실행됐지만, 기본 사용은 로그인 자동 서버가 켜져 있는 상태입니다. 캐시 영구 보존을 보장하지 않습니다.

근거: `verification/local-install.json`, `verification/local-service-lifecycle.json`. 초기 시간 정확성 측정과 잠자기/실제 픽셀 지연의 한계는 `VERIFICATION.md`를 그대로 유지했습니다. 이번 변경이 그 미검증 항목을 통과로 바꾸지는 않습니다.
