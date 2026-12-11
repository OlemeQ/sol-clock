# 실제 전자시계 비프 적용 — 2026-11-06

## 음원과 처리

BigSoundBank의 Joseph SARDIN, **Digital watch, beep #1**, ID 2254. 원본 페이지와 라이선스 페이지에서 CC0 및 편집·재배포 허용을 확인했다. 다운로드 폼의 WAV를 확보했다. 출처·원본 SHA-256·날짜는 `THIRD_PARTY_NOTICES.md` 참조.

원본은 48kHz/24bit/mono WAV, 0.399020833초. 파형과 10ms 단위 peak/RMS를 확인했으며 -40dB를 넘는 주 비프는 0.154542~0.176771초에 있다. 0.148~0.208초를 보존한 60ms WAV로 저장했다. 비프 앞 여유와 뒤 잔향을 포함하며 파일 경계에만 1ms in/3ms out 페이드, 전체 amplitude ×0.65, 16bit PCM 변환. 재합성·피치 변경·EQ·압축은 없다. 처리 후 peak 0.534515(-5.44dBFS), 첫/끝 샘플 0, clipping 없음. 파일 크기 5,838 bytes. 원본은 임시 다운로드 파일로만 두고 프로젝트에는 재생용 WAV 하나를 포함한다.

- 원본 파형: `verification/watch-beep/original-waveform.png`
- 원본·처리 후 수치 및 hash: `original-analysis.json`, `processed-analysis.json`
- 재현한 ffmpeg 필터: `atrim=start=0.148:end=0.208,asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.001,afade=t=out:st=0.057:d=0.003,volume=0.65`, codec `pcm_s16le`.

## 재생

기존 `createChimes` 인터페이스를 유지하고 oscillator 대신 녹음 buffer를 재생한다. AudioContext 및 다운로드·디코딩 promise 하나를 재사용한다. 준비 시 사용자 입력 안에서 resume을 먼저 호출한다. 실패는 화면에 알리고, 이후 직접 시작/미리 듣기 시 재시도할 수 있다. 2초 넘게 지연된 재생 요청은 버려 오래된 알림이 늦게 겹치지 않게 한다.

집중 종료는 0/0.22초 시작의 2회(파일 기준 총 0.28초), 휴식 종료는 0/0.22/0.44초 시작의 3회(총 0.50초). 각 AudioBufferSourceNode는 자연 종료 후 연결을 해제한다. 미리 듣기와 실제 전환이 동일 함수를 사용한다. 기존 main/timer/storage와 화면은 수정하지 않았으며, 기존 전환 중복 방지·자동 순환·수동 대기·일시정지·복구 정책을 그대로 사용한다. 소리 재생을 기다려 다음 세션을 시작하지 않는다.

변경: `src/sound.ts`, `src/assets/watch-beep.wav`, `tests/sound.test.ts`, `tests/browser/auto-cycle.spec.ts`, `tests/browser/watch-asset.spec.ts`, `THIRD_PARTY_NOTICES.md`, README 및 이 검증 문서, 생성된 dist.

## 확인 범위

자동 테스트는 오디오 요청 수·시각·같은 buffer 사용·캐시된 녹음 파일의 hash/디코딩과 타이머 상태를 확인한다. 실제 Safari 독립 앱·스피커·Bluetooth 이어폰의 청감 및 수시간 반복 사용은 미검증이다. 소리의 적정 크기와 선명함은 시스템 출력·음량에 따라 다르므로 실제 앱의 집중/휴식 미리 듣기에서 확인한다. 잠자기 상태의 정시 재생은 보장하지 않는다.

현재 앱이 이전 문서·서비스워커를 사용 중이면 집중을 마친 뒤 정상 종료·재실행해 새 음원을 활성화한다. 사용자 진행 세션은 강제 재시작하지 않는다.

## 최종 실행 결과

- 단위 테스트 55개 통과 (`verification/watch-beep/unit.log`).
- 격리 WebKit/Chromium 전체 테스트 90개 통과 (`browser.log`): 2회/3회 요청, ON/OFF, 수동 대기, 자동 전환, 중복 방지, 미리 듣기, 일시정지·복구, 오디오 실패 격리 및 WAV 오프라인 디코딩 포함.
- TypeScript 검사·프로덕션 빌드 통과 (`typecheck.log`, `build.log`).
- 기존 배포 스크립트로 설치 반영. HTTP 파일 9개가 빌드와 바이트 동일 (`installed-update.json`); WAV hash도 포함. 서버 PID 857 유지, LaunchAgent plist SHA-256 동일.
- 실제 설치 주소(127.0.0.1:4173)의 격리 WebKit/Chromium 환경에서도 WAV 오프라인 캐시 및 디코딩 검사 2개 통과 (`installed-browser.log`). 이 검사는 사용자의 Safari 독립 앱 저장소와 분리된 테스트다.
