# Prompt Archive

NAI 프롬프트 아카이브 — GitHub Pages + 관리자 페이지

```
index.html   사이트
style.css    디자인 (LIGHT / DARK, 글꼴 Pretendard)
app.js       사이트 동작
admin.html   관리자 페이지 (+ admin.css, admin.js)
data.json    프롬프트 목록 (관리자 페이지가 알아서 고쳐 줌)
images/      그림 폴더
```

## 1. 처음 한 번만: 사이트 올리기

1. github.com에 로그인 → 오른쪽 위 **＋ → New repository**
2. 이름 예: `prompt-archive`, **Public** 선택 → Create repository
3. 만들어진 페이지에서 **uploading an existing file** 클릭
   → 압축 푼 폴더 안의 파일을 **전부** 끌어다 놓기 (images 폴더 포함) → **Commit changes**
4. 저장소의 **Settings → Pages**
   → Source: `Deploy from a branch` / Branch: `main`, `/(root)` → **Save**
5. 1~2분 뒤 `https://내아이디.github.io/prompt-archive/` 에서 열림

## 2. 처음 한 번만: 관리자용 토큰 만들기

토큰 = 관리자 페이지가 내 저장소에 글을 올릴 수 있게 해 주는 열쇠예요.

1. github.com 오른쪽 위 프로필 사진 → **Settings**
2. 왼쪽 맨 아래 **Developer settings → Personal access tokens → Fine-grained tokens**
3. **Generate new token**
   - Token name: 아무거나 (예: archive-admin)
   - Expiration: 원하는 기간 (만료되면 다시 만들면 돼요)
   - Repository access: **Only select repositories** → `prompt-archive` 하나만 선택
   - Permissions → Repository permissions → **Contents: Read and write**
4. **Generate token** → `github_pat_...` 로 시작하는 값을 복사
   (이 화면을 벗어나면 다시 볼 수 없어요)

## 3. 평소: 프롬프트 올리기

1. `https://내아이디.github.io/prompt-archive/admin.html` 열기
2. 처음 한 번만 토큰 붙여넣고 **연결하기** (아이디·저장소 이름은 자동으로 채워져요)
   → 그 브라우저에 기억돼서 다음부터는 바로 열려요
3. **＋ 새 프롬프트** → 제목 / 태그 / 메모 / 그림 / 프롬프트 넣고 **저장하고 올리기**
4. 1~2분 뒤 사이트에 반영

- 목록에서 항목을 누르면 수정·삭제할 수 있어요
- 그림은 기본으로 webp로 줄여서 올라가요. NAI 메타데이터를 남기고 싶으면 "원본 그대로" 체크
- 처음 열릴 때 보이는 기본 테마: 관리자 페이지 왼쪽 아래 **사이트 설정 → 디자인**
- 보는 사람은 사이트 오른쪽 위 스위치로 다크/라이트를 바꿀 수 있고, 그 브라우저에 기억돼요
- 미리보기만 해보고 싶으면 주소 뒤에 `?theme=light` 또는 `?theme=dark`

## 안전 관련
- 토큰은 관리자 페이지를 연 **그 브라우저에만** 저장되고 저장소에는 올라가지 않아요
- admin.html 주소를 누가 알아도 토큰이 없으면 아무것도 못 해요
- 공용 PC에서 썼다면 **이 브라우저에서 토큰 지우기** 버튼 누르기
- 토큰이 새어 나간 것 같으면 GitHub 토큰 설정에서 바로 삭제(Revoke)

## 노션에서 한 번에 가져오기
1. 노션 **Bada's prompts** → 오른쪽 위 ••• → **내보내기** → 형식 **Markdown & CSV**, **하위 페이지 포함** → zip 받기
2. 관리자 페이지 → **노션에서 가져오기** → zip 넣기 (여러 개로 나뉘었으면 전부)
3. 미리보기에서 확인 → **N개 올리기** (커밋 한 번으로 올라가요)
- 태그: 1인→1, 2인→2, 세로·가로·v5·v4.5·픽스 그대로, 치비→CHIBI, 만화→MANHWA
- 세로/가로 태그가 없으면 그림 모양을 보고 자동으로 붙여요
- 같은 zip 을 다시 넣으면 이미 올린 글은 건너뛰어요

## 언어 (한국어 · 日本語 · English)
- 사이트 오른쪽 위 **KO / JA / EN** 으로 바꿀 수 있어요. 처음엔 보는 사람 브라우저 언어로 자동 선택돼요
- 메뉴·버튼·태그(세로→縦/Portrait 등)·섹션 이름(베이스→ベース/Base)은 자동으로 번역돼요
- 제목과 메모는 관리자 페이지의 **일본어 · 영어 번역** 칸에 적으면 그 언어로 보여요 (비우면 한국어)
- 프롬프트 본문과 '전체 복사' 내용은 번역하지 않아요
- 언어를 고정한 링크: 주소 뒤에 `?lang=ja` 또는 `?lang=en`

## 방문자 수 보기 (GoatCounter)
GitHub Pages에는 방문자 집계 기능이 없어서 무료 방문자 통계 서비스 GoatCounter를 붙여요.
통계는 로그인해야 볼 수 있어서 방문자에게는 숫자가 안 보여요.

1. goatcounter.com 에서 가입 → 코드 정하기 (예: `vastbada` → `vastbada.goatcounter.com`)
2. 관리자 페이지 → 사이트 설정 → **GoatCounter 코드**에 `vastbada` 입력 → 설정 저장
3. 1~2분 뒤부터 집계 시작. 관리자 페이지 왼쪽 **방문자** 칸의 버튼으로 통계 페이지 열기
4. (선택) 관리자 페이지 안에서 숫자를 바로 보고 싶으면
   GoatCounter → 오른쪽 위 사용자 메뉴 → API → 키 만들기 → 관리자 페이지 사이트 설정의 **API 키**에 붙여넣기
   (안 되면 통계 페이지 버튼으로 보면 돼요)

- 어떤 프롬프트를 많이 열었는지도 `prompt/글id` 로 따로 집계돼요
- 관리자 페이지를 연 브라우저는 집계에서 빠져요 (내 방문은 안 셈)
- 코드를 비우면 집계가 꺼져요

## 북마크
보는 사람 브라우저에 저장돼요 (로그인 없음, 기기끼리 공유 안 됨).
