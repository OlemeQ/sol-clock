#!/bin/zsh
set -eu
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
cd -- "${0:A:h}/.."
if ! command -v node >/dev/null; then
  print 'Node.js가 필요합니다. README의 실행 환경을 확인하세요.'
  read -r '?Enter를 누르면 닫습니다. '
  exit 1
fi
if node scripts/local-service.mjs install; then
  /usr/bin/open -a Safari 'http://127.0.0.1:4173/'
  print '\nSafari에서 파일 → Dock에 추가를 선택하세요. 이후에는 Dock 아이콘만 누르면 됩니다.'
else
  print '\n설치하지 못했습니다. 위 오류를 확인하세요.'
fi
read -r '?Enter를 누르면 닫습니다. '
