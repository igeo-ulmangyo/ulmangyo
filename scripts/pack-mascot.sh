#!/usr/bin/env bash
# 호멍이 그림(assets/homeong, git 제외)을 암호화해 assets/homeong.tar.enc 로 묶는다.
# 비밀번호는 .env 의 MASCOT_KEY (GitHub 시크릿 MASCOT_KEY 와 같은 값). 그림을 바꾸면 다시 실행해 커밋
set -euo pipefail
cd "$(dirname "$0")/.."
KEY=$(grep -E '^MASCOT_KEY=' .env | cut -d= -f2- | tr -d '\r')
[ -n "$KEY" ] || { echo ".env 에 MASCOT_KEY 가 없습니다"; exit 1; }
tar -C assets/homeong -cf - . | MASCOT_KEY="$KEY" openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:MASCOT_KEY -out assets/homeong.tar.enc
echo "assets/homeong.tar.enc 만듦 ($(stat -c %s assets/homeong.tar.enc) bytes)"
