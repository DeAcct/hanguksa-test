# Recall

Recall은 Obsidian 한국사 필기를 바탕으로 Gemini가 복습 카드를 만들어 주는 개인용 웹 앱입니다. 카드를 뒤집거나 직접 답을 입력해 복습하면 난이도 평가에 따라 다음 복습일이 정해집니다.

## 로컬 실행

Node.js 24 이상과 pnpm 12가 필요합니다.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

터미널에 표시된 localhost 주소를 여세요.

## 첫 복습

1. **홈 → 필기 가져오기**에서 Markdown 파일을 선택하세요. 진도표는 `이름.schedule.md`로 저장하면 카드 생성 대상에서 제외됩니다.
2. **설정 → Gemini API 키**에 [Google AI Studio에서 발급한 키](https://aistudio.google.com/apikey)를 입력하세요. 키는 현재 탭 메모리에만 두며 새로고침하면 사라집니다. 브라우저 개발자 도구에서 요청 헤더가 보일 수 있으므로 본인이 관리하는 기기에서만 이용하세요.
3. **보관함 → 필기**에서 파일명을 눌러 Google로 전송할 본문을 확인한 뒤 필기를 선택하고 **카드 생성**을 누르세요. 중단되면 **이어서 생성**으로 재개할 수 있습니다.
4. **공부방**에서 학습 방법과 카드를 고르고 **학습 시작**을 누르세요.

## 백업과 기기 이동

필기와 학습 기록은 현재 브라우저에만 저장됩니다. 사이트 데이터 삭제나 브라우저의 공간 정리로 로컬 기록을 잃을 수 있으니 수시로 백업하세요.

**설정 → JSON 내보내기**로 백업한 뒤 다른 기기에서 **JSON 가져오기**를 선택하세요. 백업은 필기 본문과 학습 기록이 담긴 평문 파일입니다. API 키는 다시 입력하고 필기 폴더는 다시 연결하세요.

## 테스트와 배포

- 단위·컴포넌트 테스트는 `pnpm test`, 브라우저 테스트는 `pnpm exec playwright install chromium` 후 `pnpm test:e2e`로 실행합니다.
- `pnpm build`로 타입 검사와 빌드를 실행하고 `pnpm preview`로 확인하세요. HTTPS 정적 서버에 `dist/` 전체를 올리세요. 하위 경로에 배포할 때는 빌드와 미리보기에 같은 `RECALL_BASE` 값(예: `/recall/`)을 지정하세요.

## 주요 규칙문서
- [제품 소개](PRODUCT.md)
- [기술 명세](RECALL_SPEC_FINAL.md)
- [화면 설계](DESIGN.md)
- [라이선스](public/licenses)
