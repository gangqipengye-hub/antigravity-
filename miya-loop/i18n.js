export const LOCALES = ['zh-CN', 'zh-TW', 'en', 'ja', 'ko'];

const DICT = {
  'app.name': { 'zh-CN': '星弥主题', 'zh-TW': '星彌主題', en: 'Miya Theme', ja: 'ミヤ・テーマ', ko: '미야 테마' },
  'app.edition': { 'zh-CN': '星弥主题 2.0', 'zh-TW': '星彌主題 2.0', en: 'Miya Theme 2.0', ja: 'ミヤ・テーマ 2.0', ko: '미야 테마 2.0' },
  'app.tagline': { 'zh-CN': '星海回眸 · 星弥', 'zh-TW': '星海回眸 · 星彌', en: 'Starlight Gaze · Miya', ja: '星海のまなざし · ミヤ', ko: '별바다의 시선 · 미야' },
  'app.unofficial': { 'zh-CN': '非官方主题伴侣，不修改 Antigravity 安装文件', 'zh-TW': '非官方主題伴侶，不修改 Antigravity 安裝檔', en: 'Unofficial companion. Antigravity installation files stay untouched.', ja: '非公式テーマです。Antigravity のインストールファイルは変更しません。', ko: '비공식 테마입니다. Antigravity 설치 파일은 수정하지 않습니다.' },
  'mode.dynamic': { 'zh-CN': '动态壁纸', 'zh-TW': '動態桌布', en: 'Dynamic', ja: '動く壁紙', ko: '움직이는 배경' },
  'mode.static': { 'zh-CN': '静态壁纸', 'zh-TW': '靜態桌布', en: 'Static', ja: '静止画', ko: '정지 배경' },
  'wallpaper.library': { 'zh-CN': '壁纸库', 'zh-TW': '桌布庫', en: 'Wallpaper library', ja: '壁紙ライブラリ', ko: '배경 보관함' },
  'wallpaper.rotate': { 'zh-CN': '自动轮换', 'zh-TW': '自動輪播', en: 'Auto-rotate', ja: '自動切り替え', ko: '자동 전환' },
  'wallpaper.import': { 'zh-CN': '导入本地文件', 'zh-TW': '匯入本機檔案', en: 'Import file', ja: 'ファイルを読み込む', ko: '파일 가져오기' },
  'wallpaper.download': { 'zh-CN': '下载当前壁纸', 'zh-TW': '下載目前桌布', en: 'Download wallpaper', ja: '壁紙を保存', ko: '배경 내려받기' },
  'material.label': { 'zh-CN': '材质', 'zh-TW': '材質', en: 'Material', ja: '質感', ko: '재질' },
  'material.frost': { 'zh-CN': '霜华玻璃', 'zh-TW': '霜華玻璃', en: 'Frosted glass', ja: 'フロストガラス', ko: '프로스트 글라스' },
  'material.crystal': { 'zh-CN': '晶簇', 'zh-TW': '晶簇', en: 'Crystal', ja: 'クリスタル', ko: '크리스털' },
  'material.aurora': { 'zh-CN': '极光', 'zh-TW': '極光', en: 'Aurora', ja: 'オーロラ', ko: '오로라' },
  'blur.label': { 'zh-CN': '模糊', 'zh-TW': '模糊', en: 'Blur', ja: 'ぼかし', ko: '흐림' },
  'brightness.label': { 'zh-CN': '亮度', 'zh-TW': '亮度', en: 'Brightness', ja: '明るさ', ko: '밝기' },
  'splash.full': { 'zh-CN': '完整开场', 'zh-TW': '完整開場', en: 'Full splash', ja: 'フル演出', ko: '전체 연출' },
  'splash.fast': { 'zh-CN': '快速开场', 'zh-TW': '快速開場', en: 'Fast splash', ja: '短縮演出', ko: '빠른 연출' },
  'splash.off': { 'zh-CN': '关闭开场', 'zh-TW': '關閉開場', en: 'Splash off', ja: '演出オフ', ko: '연출 끄기' },
  'splash.once': { 'zh-CN': '只播一次', 'zh-TW': '只播一次', en: 'Play once', ja: '一度だけ', ko: '한 번만' },
  'splash.replay': { 'zh-CN': '重播开场', 'zh-TW': '重播開場', en: 'Replay splash', ja: '演出を再生', ko: '연출 다시 보기' },
  'splash.skip': { 'zh-CN': '跳过', 'zh-TW': '跳過', en: 'Skip', ja: 'スキップ', ko: '건너뛰기' },
  'effort.label': { 'zh-CN': '思考强度', 'zh-TW': '思考強度', en: 'Thinking', ja: '思考の強さ', ko: '사고 강도' },
  'effort.low': { 'zh-CN': '低', 'zh-TW': '低', en: 'Low', ja: '低', ko: '낮음' },
  'effort.medium': { 'zh-CN': '中', 'zh-TW': '中', en: 'Med', ja: '中', ko: '중간' },
  'effort.high': { 'zh-CN': '高', 'zh-TW': '高', en: 'High', ja: '高', ko: '높음' },
  'effort.xhigh': { 'zh-CN': '超', 'zh-TW': '超', en: 'Ultra', ja: '超', ko: '최고' },
  'effort.fallback': { 'zh-CN': '已记住档位，宿主界面变化时会再次写回', 'zh-TW': '已記住檔位，宿主介面變化時會再次寫回', en: 'Effort saved. It will be written back when the host UI is recognized again.', ja: '段階を保存しました。画面を再認識できたら書き戻します。', ko: '단계를 저장했습니다. 화면을 다시 인식하면 반영합니다.' },
  'context.label': { 'zh-CN': '上下文', 'zh-TW': '上下文', en: 'Context', ja: 'コンテキスト', ko: '컨텍스트' },
  'context.tokens': { 'zh-CN': '输入', 'zh-TW': '輸入', en: 'Input', ja: '入力', ko: '입력' },
  'context.cache': { 'zh-CN': '缓存命中', 'zh-TW': '快取命中', en: 'Cache hit', ja: 'キャッシュ命中', ko: '캐시 적중' },
  'context.compact': { 'zh-CN': '压缩 /compact', 'zh-TW': '壓縮 /compact', en: 'Compact', ja: '圧縮 /compact', ko: '압축 /compact' },
  'context.empty': { 'zh-CN': '等待会话记录', 'zh-TW': '等待對話紀錄', en: 'Waiting for a transcript', ja: '会話ログを待機中', ko: '대화 기록을 기다리는 중' },
  'context.model': { 'zh-CN': '模型', 'zh-TW': '模型', en: 'Model', ja: 'モデル', ko: '모델' },
  'context.quota': { 'zh-CN': '剩余额度', 'zh-TW': '剩餘額度', en: 'Quota left', ja: '残り枠', ko: '남은 한도' },
  'orb.material': { 'zh-CN': '材质', 'zh-TW': '材質', en: 'Material', ja: '質感', ko: '재질' },
  'orb.blur': { 'zh-CN': '模糊', 'zh-TW': '模糊', en: 'Blur', ja: 'ぼかし', ko: '흐림' },
  'orb.brightness': { 'zh-CN': '亮度', 'zh-TW': '亮度', en: 'Light', ja: '明るさ', ko: '밝기' },
  'orb.splash': { 'zh-CN': '开场', 'zh-TW': '開場', en: 'Splash', ja: '演出', ko: '연출' },
  'orb.settings': { 'zh-CN': '设置', 'zh-TW': '設定', en: 'Settings', ja: '設定', ko: '설정' },
  'settings.title': { 'zh-CN': '星弥设置', 'zh-TW': '星彌設定', en: 'Miya settings', ja: 'ミヤ設定', ko: '미야 설정' },
  'settings.language': { 'zh-CN': '语言', 'zh-TW': '語言', en: 'Language', ja: '言語', ko: '언어' },
  'settings.splash': { 'zh-CN': '开场动画', 'zh-TW': '開場動畫', en: 'Startup splash', ja: '起動演出', ko: '시작 연출' },
  'settings.pet': { 'zh-CN': '桌宠', 'zh-TW': '桌寵', en: 'Desktop pet', ja: 'デスクトップペット', ko: '데스크톱 펫' },
  'settings.close': { 'zh-CN': '关闭', 'zh-TW': '關閉', en: 'Close', ja: '閉じる', ko: '닫기' },
  'settings.glass': { 'zh-CN': '磨砂界面', 'zh-TW': '磨砂介面', en: 'Frosted surfaces', ja: 'すりガラス面', ko: '프로스트 표면' },
  'pet.wave': { 'zh-CN': '嗨，我在星海边等你。', 'zh-TW': '嗨，我在星海邊等你。', en: 'Hi. I saved you a seat by the star sea.', ja: 'こんにちは。星の海で待ってたよ。', ko: '안녕. 별바다에서 기다리고 있었어.' },
  'pet.idle': { 'zh-CN': '慢慢写就好，星光不着急。', 'zh-TW': '慢慢寫就好，星光不著急。', en: 'Take your time. The starlight can wait.', ja: 'ゆっくりでいいよ。星明かりは急がないから。', ko: '천천히 해도 돼. 별빛은 서두르지 않아.' },
  'pet.perch': { 'zh-CN': '我在输入框边上守着。', 'zh-TW': '我在輸入框邊上守著。', en: 'I am perched beside the composer.', ja: '入力欄のそばで見張ってるね。', ko: '입력창 옆에서 지키고 있을게.' },
  'pet.coding': { 'zh-CN': '这段思路好亮，我帮你记着。', 'zh-TW': '這段思路好亮，我幫你記著。', en: 'That idea is bright. I will keep watch.', ja: 'その考え、すごく明るいね。', ko: '그 생각, 정말 밝다. 내가 지켜볼게.' },
  'pet.star_hop': { 'zh-CN': '跳过一颗小星星！', 'zh-TW': '跳過一顆小星星！', en: 'Hopped over a little star!', ja: '小さな星をぴょんと越えたよ！', ko: '작은 별을 폴짝 넘었어!' },
  'pet.sleepy': { 'zh-CN': '有点困了……你也休息一下吧。', 'zh-TW': '有點睏了……你也休息一下吧。', en: 'A little sleepy… you should rest too.', ja: 'ちょっと眠いな……あなたも休んで。', ko: '조금 졸려…… 너도 잠깐 쉬어.' },
  'pet.curious': { 'zh-CN': '下一句会是什么呢？', 'zh-TW': '下一句會是什麼呢？', en: 'What will the next line be?', ja: '次の一行はなんだろう？', ko: '다음 문장은 뭘까?' },
  'pet.cheer': { 'zh-CN': '完成得好漂亮！', 'zh-TW': '完成得好漂亮！', en: 'That landed beautifully!', ja: 'きれいに決まったね！', ko: '정말 예쁘게 끝났어!' },
  'pet.drag': { 'zh-CN': '轻一点，我跟着你走。', 'zh-TW': '輕一點，我跟著你走。', en: 'Gently. I will follow.', ja: 'やさしくね。ついていくよ。', ko: '살살. 따라갈게.' },
  'pet.think': { 'zh-CN': '我在认真想。', 'zh-TW': '我在認真想。', en: 'Thinking it through.', ja: 'ちゃんと考えてるよ。', ko: '곰곰이 생각 중이야.' },
  'pet.click': { 'zh-CN': '我在这儿，上下文也帮你看着。', 'zh-TW': '我在這兒，上下文也幫你看著。', en: 'I am here, and I am watching the context with you.', ja: 'ここにいるよ。コンテキストも一緒に見てる。', ko: '여기 있어. 컨텍스트도 같이 보고 있을게.' },
  'pet.done': { 'zh-CN': '这一段写完啦。', 'zh-TW': '這一段寫完啦。', en: 'That turn is finished.', ja: 'このターン、終わったよ。', ko: '이번 차례가 끝났어.' },
  'pet.error': { 'zh-CN': '刚才好像卡住了，要不要再试一次？', 'zh-TW': '剛才好像卡住了，要不要再試一次？', en: 'That one snagged. Want to try again?', ja: 'さっき少し引っかかったみたい。もう一度試す？', ko: '방금 조금 걸렸어. 다시 해볼까?' },
  'reveal.explorer': { 'zh-CN': '在资源管理器中显示', 'zh-TW': '在檔案總管中顯示', en: 'Show in Explorer', ja: 'エクスプローラーで表示', ko: '탐색기에서 보기' },
  'tray.show': { 'zh-CN': '显示桌宠', 'zh-TW': '顯示桌寵', en: 'Show pet', ja: 'ペットを表示', ko: '펫 보이기' },
  'tray.hide': { 'zh-CN': '隐藏桌宠', 'zh-TW': '隱藏桌寵', en: 'Hide pet', ja: 'ペットを隠す', ko: '펫 숨기기' },
  'tray.reset': { 'zh-CN': '回到原位', 'zh-TW': '回到原位', en: 'Reset pet position', ja: '位置を戻す', ko: '펫 위치 되돌리기' },
  'tray.quit': { 'zh-CN': '退出主题', 'zh-TW': '結束主題', en: 'Quit theme', ja: 'テーマを終了', ko: '테마 종료' },
  'dock.hint': { 'zh-CN': '悬停可展开快捷光球', 'zh-TW': '懸停可展開快捷光球', en: 'Hover for quick controls', ja: 'ホバーでクイック操作', ko: '마우스를 올리면 빠른 조작' },
  'status.connected': { 'zh-CN': '星弥已接入', 'zh-TW': '星彌已接入', en: 'Miya is connected', ja: 'ミヤが接続しました', ko: '미야가 연결되었습니다' },
  'status.waiting': { 'zh-CN': '等待 Antigravity', 'zh-TW': '等待 Antigravity', en: 'Waiting for Antigravity', ja: 'Antigravity を待機中', ko: 'Antigravity 대기 중' },
  'import.ok': { 'zh-CN': '壁纸已加入图库', 'zh-TW': '桌布已加入圖庫', en: 'Wallpaper added to the library', ja: '壁紙をライブラリに追加しました', ko: '배경을 보관함에 넣었습니다' },
  'import.bad': { 'zh-CN': '只接受 MP4 / WebM / JPG / PNG / WebP', 'zh-TW': '只接受 MP4 / WebM / JPG / PNG / WebP', en: 'Use MP4, WebM, JPG, PNG, or WebP', ja: 'MP4 / WebM / JPG / PNG / WebP のみ', ko: 'MP4 / WebM / JPG / PNG / WebP만 가능' },
  'unit.tokens': { 'zh-CN': 'tokens', 'zh-TW': 'tokens', en: 'tokens', ja: 'tokens', ko: 'tokens' },
  'common.on': { 'zh-CN': '开', 'zh-TW': '開', en: 'On', ja: 'オン', ko: '켜짐' },
  'common.off': { 'zh-CN': '关', 'zh-TW': '關', en: 'Off', ja: 'オフ', ko: '꺼짐' },
  'demo.preview': { 'zh-CN': '浏览器预览', 'zh-TW': '瀏覽器預覽', en: 'Browser preview', ja: 'ブラウザプレビュー', ko: '브라우저 미리보기' },
  'demo.composer': { 'zh-CN': '给星弥说点什么…', 'zh-TW': '給星彌說點什麼…', en: 'Say something to Miya…', ja: 'ミヤに何か書いて…', ko: '미야에게 한마디…' },
  'demo.send': { 'zh-CN': '发送', 'zh-TW': '傳送', en: 'Send', ja: '送信', ko: '보내기' },
  'demo.model': { 'zh-CN': '星海模型', 'zh-TW': '星海模型', en: 'Star sea model', ja: '星海モデル', ko: '별바다 모델' },
  'demo.line1': { 'zh-CN': '星光落在窗沿上。今天也一起把思路写清楚吧。', 'zh-TW': '星光落在窗沿上。今天也一起把思路寫清楚吧。', en: 'Starlight is on the sill. Let us write the idea clearly today.', ja: '窓辺に星明かり。今日も考えをはっきり書こう。', ko: '창가에 별빛이 내려앉았어. 오늘도 생각을 또렷하게 적어 보자.' },
  'demo.line2': { 'zh-CN': '先看动态壁纸、磨砂界面，再摸摸桌宠。', 'zh-TW': '先看動態桌布、磨砂介面，再摸摸桌寵。', en: 'Start with the living wallpaper and frosted glass, then meet the pet.', ja: '動く壁紙とすりガラスを見てから、ペットに触れてみて。', ko: '움직이는 배경과 프로스트 화면을 본 뒤 펫을 만나 봐.' },
  'demo.you': { 'zh-CN': '你', 'zh-TW': '你', en: 'You', ja: 'あなた', ko: '나' },
};

export const KEYS = Object.freeze(Object.keys(DICT));

export function normalizeLocale(input) {
  if (!input) return 'zh-CN';
  const raw = String(input).trim().replace('_', '-');
  const lower = raw.toLowerCase();
  if (lower === 'zh-tw' || lower === 'zh-hk' || lower === 'zh-hant' || lower.startsWith('zh-tw') || lower.startsWith('zh-hk')) return 'zh-TW';
  if (lower === 'zh' || lower.startsWith('zh-')) return 'zh-CN';
  if (lower === 'ja' || lower.startsWith('ja-')) return 'ja';
  if (lower === 'ko' || lower.startsWith('ko-')) return 'ko';
  if (lower === 'en' || lower.startsWith('en-')) return 'en';
  if (LOCALES.includes(raw)) return raw;
  return 'zh-CN';
}

export function t(locale, key) {
  const lang = normalizeLocale(locale);
  const row = DICT[key];
  if (!row) return key;
  return row[lang] || row['zh-CN'] || key;
}

export function dictionary() {
  return DICT;
}

export function missingKeys(locale) {
  const lang = normalizeLocale(locale);
  return KEYS.filter((key) => !DICT[key][lang]);
}

if (typeof globalThis !== 'undefined') {
  globalThis.MiyaI18n = { LOCALES, KEYS, normalizeLocale, t, dictionary, missingKeys };
}
