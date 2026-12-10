// scripts/check-reminders.js (GitHub Actionsから毎日無料実行・Discord通知版)
const admin = require('firebase-admin');

admin.initializeApp({
  credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT))
});
const db = admin.firestore();

// 指定タイムゾーンでの「今日 (YYYY-MM-DD)」をUTCミリ秒で取得
function getTodayInTimeZone(timeZone) {
  const tz = timeZone === 'Asia/Tokyo' ? 'Asia/Tokyo' : 'America/Phoenix';
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());
  const y = Number(parts.find(p => p.type === 'year').value);
  const m = Number(parts.find(p => p.type === 'month').value);
  const d = Number(parts.find(p => p.type === 'day').value);
  return Date.UTC(y, m - 1, d);
}

async function main() {
  const appId = 'my-team-task-app'; // ← ご自身の src/App.jsx 内の appId と合わせてください
  const webhookUrl = process.env.DISCORD_WEBHOOK_URL;
  if (!webhookUrl) throw new Error('DISCORD_WEBHOOK_URL が未設定です');

  const membersSnap = await db.collection(`artifacts/${appId}/public/data/members`).get();
  const members = membersSnap.docs.map(d => ({ id: d.id, ...d.data() }));

  const tasksSnap = await db.collection(`artifacts/${appId}/public/data/tasks`).get();

  for (const docSnap of tasksSnap.docs) {
    const task = docSnap.data();
    const [y, m, d] = (task.dueDate || '').split('-').map(Number);
    if (!y) continue;

    const tz = task.dueTimezone || 'America/Phoenix';
    const tzLabel = tz === 'Asia/Tokyo' ? '🇯🇵 日本時間 JST' : '🇺🇸 メサ時間 MST';
    const todayUtc = getTodayInTimeZone(tz);
    const dueUtc = Date.UTC(y, m - 1, d);
    const diffDays = Math.round((dueUtc - todayUtc) / (1000 * 60 * 60 * 24));

    if (diffDays !== 3 && diffDays !== 1) continue;
    if (diffDays === 3 && task.reminded3Days) continue;
    if (diffDays === 1 && task.reminded1Day) continue;

    const targets = task.assigneeType === 'ALL'
      ? members
      : members.filter(mb => (task.assigneeIds || []).includes(mb.id));
    const incomplete = targets.filter(mb => !(task.completedBy || []).includes(mb.id));
    if (incomplete.length === 0) continue;

    const mentions = incomplete
      .map(mb => (mb.discordUserId ? `<@${mb.discordUserId}>` : `@${mb.name}`))
      .join(' ');

    const header = diffDays === 1
      ? '🚨 **【明日が期限です！】** 未完了のタスクがあります'
      : '⏰ **【期限3日前リマインド】** 未完了のタスクがあります';

    const fields = [
      { name: '📅 期限', value: `${task.dueDate} (${tzLabel})`, inline: true },
      { name: '⏳ 未完了メンバー', value: incomplete.map(mb => mb.name).join('、'), inline: true }
    ];
    if (task.link) {
      const url = /^https?:\/\//i.test(task.link) ? task.link : `https://${task.link}`;
      fields.push({ name: '🔗 関連リンク', value: url, inline: false });
    }

    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'TeamSync Task',
        content: `${mentions}\n${header}`,
        embeds: [{
          title: `📌 ${task.title}`,
          description: task.description || '詳細はアプリをご確認ください。',
          color: diffDays === 1 ? 15158332 : 15105570,
          fields
        }]
      })
    });

    if (!res.ok) {
      console.error('Discord send failed:', res.status);
      continue;
    }

    await docSnap.ref.update(
      diffDays === 3
        ? { reminded3Days: true, reminded3DaysAt: new Date().toISOString() }
        : { reminded1Day: true, reminded1DayAt: new Date().toISOString() }
    );
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});