// シンプルなExpress + Socket.IOサーバー
const path = require('path');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

// 静的ファイルを配信するフォルダ（public）
app.use(express.static(path.join(__dirname, 'public')));

// ルートにアクセスしたときに index.html を返す（静的配信で自動的に処理されるが明示）
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ===== ロビー用の簡易的な参加者管理（ステップ2〜） =====
// 1つの共通ロビーにいるユーザー一覧を管理します。
let lobbyUsers = []; // { id, name }

// ===== お題データ（ステップ3〜） =====
// 実際には別JSONに切り出してもよいが、まずはコード内に直接定義
const topics = [
  { id: 1, title: 'カレー', ngWords: ['辛い', 'インド', '食べる'] },
  { id: 2, title: 'サッカー', ngWords: ['ボール', 'ゴール', '蹴る'] },
  { id: 3, title: 'スマートフォン', ngWords: ['電話', 'アプリ', '画面'] },
  { id: 4, title: '新幹線', ngWords: ['速い', '電車', '駅'] },
  { id: 5, title: 'ピアノ', ngWords: ['音楽', '鍵盤', '弾く'] },
  { id: 6, title: 'ハンバーガー', ngWords: ['パン', '肉', 'ファストフード'] },
  { id: 7, title: '花火', ngWords: ['夜', '夏', '空'] },
  { id: 8, title: '図書館', ngWords: ['本', '静か', '借りる'] },
  { id: 9, title: '宇宙飛行士', ngWords: ['宇宙', 'ロケット', '無重力'] },
  { id: 10, title: '温泉', ngWords: ['お湯', '風呂', '旅館'] },
  { id: 11, title: 'パンダ', ngWords: ['白黒', '中国', '竹'] },
  { id: 12, title: 'バイオリン', ngWords: ['弦', 'クラシック', '弾く'] },
  { id: 13, title: 'ラーメン', ngWords: ['麺', 'スープ', '丼'] },
  { id: 14, title: '野球', ngWords: ['バット', 'ボール', 'ホームラン'] },
  { id: 15, title: '水族館', ngWords: ['魚', '水槽', 'イルカ'] },
  { id: 16, title: '遊園地', ngWords: ['ジェットコースター', '観覧車', 'チケット'] },
  { id: 17, title: 'カメラ', ngWords: ['写真', 'レンズ', '撮る'] },
  { id: 18, title: '折り紙', ngWords: ['紙', '折る', '鶴'] },
  { id: 19, title: 'エレベーター', ngWords: ['上下', 'ボタン', '階'] },
  { id: 20, title: 'ショッピングモール', ngWords: ['店', '買い物', '人'] },
];

// ===== ハードモード用お題（抽象的・説明しにくい概念） =====
const hardTopics = [
  { id: 101, title: '時間', ngWords: ['時計', '過去', '未来'] },
  { id: 102, title: '愛', ngWords: ['心', '恋', '好き'] },
  { id: 103, title: '自由', ngWords: ['縛られない', 'やりたい', 'ルール'] },
  { id: 104, title: '幸せ', ngWords: ['楽しい', '笑顔', '心'] },
  { id: 105, title: '友情', ngWords: ['友達', '信頼', '仲'] },
  { id: 106, title: '夢', ngWords: ['寝る', '将来', '叶う'] },
  { id: 107, title: '正義', ngWords: ['悪', '法', '正しい'] },
  { id: 108, title: '美しさ', ngWords: ['きれい', '見た目', '芸術'] },
  { id: 109, title: '孤独', ngWords: ['一人', '寂しい', '友達'] },
  { id: 110, title: '希望', ngWords: ['未来', '明るい', '願い'] },
  { id: 111, title: '勇気', ngWords: ['怖い', '挑戦', '行動'] },
  { id: 112, title: '信頼', ngWords: ['信じる', '約束', '裏切らない'] },
  { id: 113, title: '責任', ngWords: ['義務', 'やるべき', '任される'] },
  { id: 114, title: '成長', ngWords: ['大きくなる', '学ぶ', '変わる'] },
  { id: 115, title: '選択', ngWords: ['選ぶ', '決める', 'どっち'] },
  { id: 116, title: '記憶', ngWords: ['覚える', '過去', '頭'] },
  { id: 117, title: '想像力', ngWords: ['想像', '創造', '頭'] },
  { id: 118, title: '直感', ngWords: ['感じる', '理由', 'なんとなく'] },
  { id: 119, title: '矛盾', ngWords: ['反対', '両立', 'おかしい'] },
  { id: 120, title: '無限', ngWords: ['終わり', '限り', 'ずっと'] },
];

// 現在進行中のラウンド情報（親、お題など）
// answers: { [socketId]: { name, answer, correct, at } }
let currentRound = null; // { parentId, parentName, topic, answers?, winnerId?, winnerName?, finished?, timeoutHandle? }

// ラウンドを終了し、結果を全員に通知するヘルパー
function finalizeRound(reason = 'normal') {
  if (!currentRound || currentRound.finished) {
    return;
  }

  currentRound.finished = true;

  if (currentRound.timeoutHandle) {
    clearTimeout(currentRound.timeoutHandle);
    currentRound.timeoutHandle = null;
  }

  const correctTitle = currentRound.topic.title;
  const hasWinner = !!currentRound.winnerId;
  const winnerName = currentRound.winnerName || null;
  const answersArray = Object.values(currentRound.answers || {});

  io.emit('roundResult', {
    hasWinner,
    winnerName,
    correctTitle,
    answers: answersArray,
    reason,
  });

  // 次のラウンドを開始できるようにリセット
  currentRound = null;
}

io.on('connection', (socket) => {
  console.log('ユーザーが接続しました:', socket.id);

  // ロビーに参加
  socket.on('joinLobby', ({ name }) => {
    // ソケットに名前を保存しておく（切断時に使う）
    socket.data.username = name;

    // すでに同じIDがあれば更新、なければ追加
    const existingIndex = lobbyUsers.findIndex((u) => u.id === socket.id);
    if (existingIndex >= 0) {
      lobbyUsers[existingIndex].name = name;
    } else {
      lobbyUsers.push({ id: socket.id, name });
    }

    console.log('ロビー参加:', name, socket.id);
    // 全クライアントに最新の参加者リストを送信
    io.emit('lobbyUsers', lobbyUsers);
  });

  // ===== ステップ3: ゲーム開始リクエスト =====
  socket.on('startGame', (payload) => {
    const hardMode = payload && payload.hardMode === true;

    // 進行中のラウンドがある場合は新しいゲームを開始しない
    if (currentRound && !currentRound.finished) {
      socket.emit('gameStartError', { message: '前のラウンドがまだ進行中です。' });
      return;
    }
    // 最低2人いないとゲーム開始しない
    if (lobbyUsers.length < 2) {
      console.log('ゲーム開始リクエストが来たが、参加者が2人未満のため開始できません。');
      socket.emit('gameStartError', { message: '参加者が2人以上必要です。' });
      return;
    }

    // 親をランダムに1人選ぶ
    const parentIndex = Math.floor(Math.random() * lobbyUsers.length);
    const parent = lobbyUsers[parentIndex];

    // お題をランダムに1つ選ぶ（ハードモードなら抽象的なお題）
    const topicList = hardMode ? hardTopics : topics;
    const topicIndex = Math.floor(Math.random() * topicList.length);
    const topic = topicList[topicIndex];

    console.log('ゲーム開始！親:', parent.name, 'お題:', topic.title);

    // 現在のラウンドとして保存（親の説明受付や判定のため）
    currentRound = {
      parentId: parent.id,
      parentName: parent.name,
      topic,
      answers: {},
      finished: false,
      timeoutHandle: null,
    };

    // 全員に「誰が親か」を通知
    io.emit('gameStarted', { parentId: parent.id, parentName: parent.name });

    // 親本人には「親用の情報（お題＋NGワード）」を送る
    io.to(parent.id).emit('roundInfo', {
      role: 'parent',
      topic,
    });

    // 親以外のプレイヤーには「子としての情報（お題はまだ伏せる）」を送る
    lobbyUsers
      .filter((u) => u.id !== parent.id)
      .forEach((child) => {
        io.to(child.id).emit('roundInfo', {
          role: 'child',
          // 将来的に子用の情報を増やす場合はここに追加
        });
      });
  });

  // ===== ステップ4: 親の説明文の受付 & NGワードチェック =====
  socket.on('submitExplanation', ({ text }) => {
    if (!currentRound) {
      socket.emit('explanationRejected', { message: 'まだゲームが開始されていません。' });
      return;
    }

    if (socket.id !== currentRound.parentId) {
      socket.emit('explanationRejected', { message: '説明を送信できるのは親だけです。' });
      return;
    }

    const trimmed = (text || '').trim();
    if (!trimmed) {
      socket.emit('explanationRejected', { message: '説明文が空です。' });
      return;
    }

    // サーバー側でも保険としてNGワードチェックを行う
    const { topic } = currentRound;
    const hit = topic.ngWords.find((ng) => trimmed.includes(ng));
    if (hit) {
      console.log('NGワード検出のため説明を却下:', hit);
      socket.emit('explanationRejected', {
        message: `NGワード「${hit}」が含まれているため、説明は送信できません。`,
      });
      return;
    }

    console.log('親の説明を受信:', trimmed);

    // 全員に親の説明文を共有
    io.emit('explanationSubmitted', { text: trimmed });

    // 回答情報の初期化
    currentRound.answers = {};

    // 子の回答フェーズのタイムアウト（30秒 + 少し余裕）
    if (currentRound.timeoutHandle) {
      clearTimeout(currentRound.timeoutHandle);
    }
    currentRound.timeoutHandle = setTimeout(() => {
      // タイムアウト時点でまだラウンドが続いていれば終了
      finalizeRound('timeout');
    }, 31_000);
  });

  // ===== ステップ5: 子の回答受付 & 正誤判定 =====
  socket.on('submitAnswer', ({ answer }) => {
    if (!currentRound) {
      return;
    }
    // 親は回答できない
    if (socket.id === currentRound.parentId) {
      return;
    }

    const trimmed = (answer || '').trim();
    if (!trimmed) {
      return;
    }

    // すでにこのプレイヤーの回答が登録されていたら無視
    if (currentRound.answers && currentRound.answers[socket.id]) {
      return;
    }

    // 完全一致判定（ひらがな/カタカナの違いなどは現時点では考慮しない）
    const correctTitle = currentRound.topic.title;
    const correct = trimmed === correctTitle;

    if (!currentRound.answers) {
      currentRound.answers = {};
    }

    currentRound.answers[socket.id] = {
      name: socket.data.username || '名無し',
      answer: trimmed,
      correct,
      at: Date.now(),
    };

    // 個別の結果を返す
    socket.emit('answerResult', { correct, correctTitle });

    // 親や他のプレイヤー向けに、この回答を共有
    io.emit('answerRecorded', {
      name: socket.data.username || '名無し',
      answer: trimmed,
      correct,
    });

    // まだ勝者が決まっていない & 今の回答が正解なら勝者として記録
    // （ただしラウンド自体は、全員が回答するか時間切れになるまで続ける）
    if (!currentRound.winnerId && correct) {
      currentRound.winnerId = socket.id;
      currentRound.winnerName = socket.data.username || '名無し';

      console.log('正解者:', currentRound.winnerName);
    }

    // すべての子が回答し終えた場合もラウンドを終了
    const totalChildren = Math.max(lobbyUsers.length - 1, 0);
    const answeredCount = Object.keys(currentRound.answers || {}).length;
    if (totalChildren > 0 && answeredCount >= totalChildren) {
      finalizeRound('allAnswered');
    }
  });

  socket.on('disconnect', () => {
    console.log('ユーザーが切断しました:', socket.id);

    // 切断したユーザーをロビーから削除
    const beforeCount = lobbyUsers.length;
    lobbyUsers = lobbyUsers.filter((u) => u.id !== socket.id);
    const afterCount = lobbyUsers.length;

    if (beforeCount !== afterCount) {
      console.log('ロビーから削除:', socket.data.username || socket.id);
      // 残りのクライアントに更新されたリストを送る
      io.emit('lobbyUsers', lobbyUsers);
    }
  });
});

// ポート設定（RenderやGlitch対応のため環境変数も考慮）
// ※3000番が他のアプリで使われているようなので、3001 に変更します
const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`サーバー起動: http://localhost:${PORT}`);
});

