// クライアント側 Socket.IO 処理（ステップ2：ロビー機能）

const socket = io(); // サーバーに接続

const usernameInput = document.getElementById('usernameInput');
const joinButton = document.getElementById('joinButton');
const userList = document.getElementById('userList');
const startGameButton = document.getElementById('startGameButton');
const hardModeCheck = document.getElementById('hardModeCheck');
const gameStatus = document.getElementById('gameStatus');
const timerDisplay = document.getElementById('timerDisplay');
const mainArea = document.getElementById('mainArea');
const inputArea = document.getElementById('inputArea');

let hasJoined = false;
let myRole = null; // 'parent' | 'child' | null
let currentTopic = null; // 親だけが知っているお題情報
let hasAnswered = false; // 子がすでに回答したかどうか
let timerId = null;
let remainingSeconds = null;
let roundActive = false;

joinButton.addEventListener('click', () => {
  const name = usernameInput.value.trim();
  if (!name) {
    alert('ユーザー名を入力してください');
    return;
  }

  if (hasJoined) {
    return;
  }

  socket.emit('joinLobby', { name });
  hasJoined = true;
  usernameInput.disabled = true;
  joinButton.disabled = true;
  joinButton.textContent = '入室済み';
});

// サーバーから参加者リストを受け取ったとき
socket.on('lobbyUsers', (users) => {
  // 一旦リストをクリア
  userList.innerHTML = '';

  users.forEach((user) => {
    const li = document.createElement('li');
    li.className = 'list-group-item';
    li.textContent = user.name;
    userList.appendChild(li);
  });
});

// ===== ステップ3〜4: ゲーム開始 → 親決定 → お題配布 → 親の説明入力 =====

// タイマー更新用のヘルパー
function startTimer(seconds) {
  if (timerId) {
    clearInterval(timerId);
  }
  remainingSeconds = seconds;
  timerDisplay.textContent = `${remainingSeconds} 秒`;

  timerId = setInterval(() => {
    remainingSeconds -= 1;
    if (remainingSeconds <= 0) {
      clearInterval(timerId);
      timerId = null;
      remainingSeconds = 0;
      timerDisplay.textContent = '時間切れ';
      // 入力エリアを無効化（親の説明・子の回答どちらにも対応）
      const parentTextarea = document.getElementById('parentExplanation');
      const parentSubmitButton = document.getElementById('submitExplanationButton');
      if (parentTextarea) parentTextarea.disabled = true;
      if (parentSubmitButton) parentSubmitButton.disabled = true;

      const answerInput = document.getElementById('answerInput');
      const answerButton = document.getElementById('answerButton');
      if (answerInput) answerInput.disabled = true;
      if (answerButton) answerButton.disabled = true;
    } else {
      timerDisplay.textContent = `${remainingSeconds} 秒`;
    }
  }, 1000);
}

// 「ゲーム開始」ボタンが押されたとき
startGameButton.addEventListener('click', () => {
  if (!hasJoined) {
    alert('まずロビーに入室してください');
    return;
  }
  socket.emit('startGame', { hardMode: hardModeCheck ? hardModeCheck.checked : false });
});

// ゲーム開始情報（全員に送信）
socket.on('gameStarted', (payload) => {
  const { parentName } = payload;
  gameStatus.textContent = `ゲーム開始！今回の親は「${parentName}」さんです。`;
  console.log('[gameStarted]', payload);

  roundActive = true;
  startGameButton.disabled = true;

  // タイマー表示をリセットしておく
  timerDisplay.textContent = '--';
  mainArea.innerHTML = '<p class="text-muted">親が説明の準備中です…</p>';
  inputArea.innerHTML = '';
});

// 自分用のラウンド情報（親か子か、お題は何かなど）
socket.on('roundInfo', (payload) => {
  console.log('[roundInfo] 自分のラウンド情報:', payload);
  myRole = payload.role;

  if (payload.role === 'parent') {
    // 親になった人だけ、お題とNGワードを画面に表示
    currentTopic = payload.topic;
    const { title, ngWords } = currentTopic;

    mainArea.innerHTML = `
      <h5>あなたは <span class="text-primary">親</span> です</h5>
      <p><strong>お題:</strong> ${title}</p>
      <p><strong>NGワード:</strong> ${ngWords.join(' / ')}</p>
      <p class="text-muted">NGワードを使わずに、お題を説明してください。（60秒）</p>
    `;

    inputArea.innerHTML = `
      <div class="mb-2">
        <label for="parentExplanation" class="form-label">説明文</label>
        <textarea id="parentExplanation" class="form-control" rows="3" placeholder="ここに説明文を入力してください"></textarea>
      </div>
      <button id="submitExplanationButton" class="btn btn-primary">説明を送信</button>
    `;

    const textarea = document.getElementById('parentExplanation');
    const submitButton = document.getElementById('submitExplanationButton');

    // 60秒タイマー開始（親の説明フェーズ）
    startTimer(60);

    submitButton.addEventListener('click', () => {
      if (!currentTopic) return;
      const text = textarea.value.trim();
      if (!text) {
        alert('説明文を入力してください');
        return;
      }

      // NGワードチェック（簡易な部分一致）
      const hit = currentTopic.ngWords.find((ng) => text.includes(ng));
      if (hit) {
        alert(`NGワード「${hit}」が含まれています。別の表現を考えてみましょう！`);
        return;
      }

      // サーバーに送信
      socket.emit('submitExplanation', { text });

      // 送信後は再編集を防ぐ
      textarea.disabled = true;
      submitButton.disabled = true;
      gameStatus.textContent = '説明を送信しました。子の回答待ち…';
    });
  } else if (payload.role === 'child') {
    currentTopic = null; // 子はお題を知らない
    mainArea.innerHTML = `
      <h5>あなたは <span class="text-success">子</span> です</h5>
      <p class="text-muted">親が説明を考え中です…</p>
    `;
    inputArea.innerHTML = '';
    // 子側でもタイマーは表示だけ合わせておく（親と同じ制限時間）
    startTimer(60);
  }
});

// 親の説明がサーバーに受理されなかった場合（保険的なエラーハンドリング）
socket.on('explanationRejected', (payload) => {
  alert(payload?.message || '説明文がサーバー側で拒否されました。NGワードが含まれていないか確認してください。');
});

// 親の説明が全員に共有されたとき
socket.on('explanationSubmitted', ({ text }) => {
  mainArea.innerHTML = `
    <h5>親の説明文</h5>
    <p class="border rounded p-2 bg-light">${text}</p>
    <h6 class="mt-3">回答一覧</h6>
    <ul id="answersList" class="list-group small"></ul>
  `;

  // 子だけに回答入力欄を表示（30秒）
  if (myRole === 'child') {
    hasAnswered = false;
    inputArea.innerHTML = `
      <div class="mb-2">
        <label for="answerInput" class="form-label">あなたの回答</label>
        <input id="answerInput" type="text" class="form-control" placeholder="お題が何かを入力してください" />
      </div>
      <button id="answerButton" class="btn btn-primary">回答を送信</button>
    `;

    const answerInput = document.getElementById('answerInput');
    const answerButton = document.getElementById('answerButton');

    // 30秒タイマー開始（回答フェーズ）
    startTimer(30);

    answerButton.addEventListener('click', () => {
      if (hasAnswered) return;
      const answer = answerInput.value.trim();
      if (!answer) {
        alert('回答を入力してください');
        return;
      }
      hasAnswered = true;
      socket.emit('submitAnswer', { answer });
      answerInput.disabled = true;
      answerButton.disabled = true;
    });
  } else {
    // 親や観戦者は回答入力なし
    inputArea.innerHTML = '<p class="text-muted">子が回答中です…</p>';
  }
});

// 各子の回答が送られてきたとき（全員に共有）
socket.on('answerRecorded', ({ name, answer, correct }) => {
  const list = document.getElementById('answersList');
  if (list) {
    const li = document.createElement('li');
    li.className = 'list-group-item d-flex justify-content-between align-items-center';
    // 親には「名前：回答」、子には「名前のみ」を表示
    const leftText =
      myRole === 'parent'
        ? `${name} さん: ${answer}`
        : `${name} さん`;

    li.innerHTML = `
      <span>${leftText}</span>
      <span class="${correct ? 'text-success' : 'text-danger'}">${correct ? '正解' : '不正解'}</span>
    `;
    list.appendChild(li);
  }

  // 親画面などで「〇〇さんが不正解でした」を表示
  if (!correct) {
    gameStatus.textContent = `${name} さんが不正解でした。`;
  }
});

// 子の回答に対する結果（個別）
socket.on('answerResult', ({ correct, correctTitle }) => {
  if (correct) {
    gameStatus.textContent = `正解！あなたが正解しました！（正解：${correctTitle}）`;
  } else {
    gameStatus.textContent = `残念！不正解です。（正解：${correctTitle}）`;
  }
});

// ラウンド全体の結果（全員に表示）
socket.on('roundResult', ({ hasWinner, winnerName, correctTitle }) => {
  if (hasWinner) {
    gameStatus.textContent = `正解！${winnerName} さんが正解しました！（正解：${correctTitle}）`;
  } else {
    gameStatus.textContent = `残念！誰も正解できませんでした。（正解：${correctTitle}）`;
  }

   // ラウンド終了後はゲーム開始ボタンを再度有効化
   roundActive = false;
   startGameButton.disabled = false;
});

