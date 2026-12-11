#!/bin/zsh
set -eu
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
cd -- "${0:A:h}/.."
print 'Sol 로컬 서버 관리'
print '1 시작  2 현재 종료  3 재시작  4 상태 확인  5 로그인 자동 실행 해제'
read -r 'choice?번호: '
case "$choice" in
  1) action=start ;;
  2) action=stop ;;
  3) action=restart ;;
  4) action=status ;;
  5) action=uninstall ;;
  *) print '변경하지 않았습니다.'; exit 0 ;;
esac
node scripts/local-service.mjs "$action" || true
read -r '?Enter를 누르면 닫습니다. '
