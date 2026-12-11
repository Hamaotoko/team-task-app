import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  signInAnonymously,
  signInWithCustomToken,
  onAuthStateChanged
} from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot
} from 'firebase/firestore';
import {
  CheckCircle2,
  Circle,
  Plus,
  Users,
  Bell,
  Calendar,
  ExternalLink,
  Trash2,
  Edit3,
  MessageSquare,
  Clock,
  Search,
  Settings,
  GitBranch,
  Send,
  AlertCircle,
  Check,
  X,
  Copy,
  UserCheck,
  Sparkles,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  Globe,
  AtSign,
  Hash
} from 'lucide-react';

// ============================================================================
// Firebase 初期化（ご自身の環境へ貼る際はここを firebaseConfig に差し替えます）
// ============================================================================
const appId = 'my-team-task-app';

const firebaseConfig = {
  apiKey: "AIzaSyBanzDmoy9bghf_mId50-Nvc0syWZZg338",
  authDomain: "team-task-app-cdcaa.firebaseapp.com",
  projectId: "team-task-app-cdcaa",
  storageBucket: "team-task-app-cdcaa.firebasestorage.app",
  messagingSenderId: "153222024469",
  appId: "1:153222024469:web:ea5547aeabc9006cd0ed1c"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const isFirebaseConfigured = true;


// ============================================================================
// 管理者モード設定（URLの末尾に ?admin=合言葉 を付けて開くと管理タブが表示されます）
// 例: https://ユーザー名.github.io/team-task-app/?admin=m32508
// ※お好みの英数字の合言葉に変更してお使いください
// ============================================================================
const ADMIN_SECRET_KEY = 'm32508';

// ============================================================================
// ユーティリティ関数群
// ============================================================================

/**
 * サポートするタイムゾーン定義（アメリカ・アリゾナ州メサ MST / 日本 JST）
 * ※アリゾナ州メサ（America/Phoenix）は通年MST（UTC-7、夏時間なし）
 */
const TIMEZONES = {
  'America/Phoenix': {
    id: 'America/Phoenix',
    label: 'アメリカ・アリゾナ州メサ (MST)',
    shortLabel: 'メサ時間 (MST)',
    badgeLabel: 'MST',
    flag: '🇺🇸'
  },
  'Asia/Tokyo': {
    id: 'Asia/Tokyo',
    label: '日本時間 (JST)',
    shortLabel: '日本時間 (JST)',
    badgeLabel: 'JST',
    flag: '🇯🇵'
  }
};

const DEFAULT_TIMEZONE = 'America/Phoenix';

/**
 * 指定タイムゾーンにおける今日の日付を YYYY-MM-DD 形式で取得する
 */
const getTodayDateString = (timeZone = DEFAULT_TIMEZONE) => {
  const tz = TIMEZONES[timeZone] ? timeZone : DEFAULT_TIMEZONE;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // フォールバック
  }
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
};

/**
 * 指定タイムゾーンでの現在時刻表示を取得する（UI補助表示用）
 */
const getCurrentTimeInZone = (timeZone = DEFAULT_TIMEZONE) => {
  const tz = TIMEZONES[timeZone] ? timeZone : DEFAULT_TIMEZONE;
  try {
    return new Intl.DateTimeFormat('ja-JP', {
      timeZone: tz,
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date());
  } catch {
    return '';
  }
};

/**
 * 指定タイムゾーン基準で指定日数後の日付を YYYY-MM-DD 形式で取得する
 */
const getOffsetDateString = (offsetDays, timeZone = DEFAULT_TIMEZONE) => {
  const todayStr = getTodayDateString(timeZone);
  const [y, m, d] = todayStr.split('-').map(Number);
  const utcDate = new Date(Date.UTC(y, m - 1, d + offsetDays));
  const yy = utcDate.getUTCFullYear();
  const mm = String(utcDate.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(utcDate.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
};

/**
 * 期限日（YYYY-MM-DD）と指定タイムゾーンの今日の差分日数を計算する
 */
const getDaysUntilDue = (dueDateStr, timeZone = DEFAULT_TIMEZONE) => {
  if (!dueDateStr) return null;
  const dueParts = dueDateStr.split('-').map(Number);
  if (dueParts.length !== 3) return null;
  const todayParts = getTodayDateString(timeZone).split('-').map(Number);
  if (todayParts.length !== 3) return null;

  const dueUtc = Date.UTC(dueParts[0], dueParts[1] - 1, dueParts[2]);
  const todayUtc = Date.UTC(todayParts[0], todayParts[1] - 1, todayParts[2]);
  return Math.round((dueUtc - todayUtc) / (1000 * 60 * 60 * 24));
};

/**
 * URLを安全なリンク形式に正規化する
 */
const normalizeUrl = (url) => {
  if (!url) return '';
  const trimmed = url.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
};

/**
 * Discord ユーザーID（Snowflake: 17〜20桁の数字）を検証・正規化する
 * <@123456789012345678> の形式で貼り付けられても数字だけを抽出する
 */
const normalizeDiscordUserId = (rawInput) => {
  if (!rawInput || !rawInput.trim()) {
    return { valid: true, value: '' };
  }
  const trimmed = rawInput.trim();
  const mentionMatch = trimmed.match(/^<@!?(\d{17,20})>$/);
  if (mentionMatch) {
    return { valid: true, value: mentionMatch[1] };
  }
  if (/^\d{17,20}$/.test(trimmed)) {
    return { valid: true, value: trimmed };
  }
  return { valid: false, value: '' };
};

/**
 * Discord Webhook URL の簡易チェック
 */
const isValidDiscordWebhookUrl = (url) => {
  if (!url) return false;
  return /^https:\/\/(ptb\.|canary\.)?(discord\.com|discordapp\.com)\/api\/webhooks\/\d+\/[\w-]+/.test(
    url.trim()
  );
};

/**
 * メンバーのDiscordメンション文字列を生成する
 */
const formatMemberMention = (member) => {
  if (member.discordUserId) {
    return `<@${member.discordUserId}>`;
  }
  return `@${member.name}`;
};

/**
 * 日時を日本語の見やすいフォーマットに変換する
 */
const formatDateTime = (isoString) => {
  if (!isoString) return '';
  try {
    const d = new Date(isoString);
    return d.toLocaleString('ja-JP', {
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return isoString;
  }
};

/**
 * メンバーアバター用のカラーパレット
 */
const AVATAR_COLORS = [
  'bg-indigo-500',
  'bg-emerald-500',
  'bg-amber-500',
  'bg-rose-500',
  'bg-sky-500',
  'bg-violet-500',
  'bg-teal-500',
  'bg-pink-500'
];

// 操作者の選択状態を各端末のブラウザ（localStorage）に保存するためのキー
const CURRENT_MEMBER_STORAGE_KEY = `teamsync_current_member_${appId}`;

// ============================================================================
// メインアプリケーションコンポーネント
// ============================================================================
export default function App() {
  // 認証・接続状態
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(!isFirebaseConfigured);
  const [syncError, setSyncError] = useState(null);

  // コアデータ（Firestoreまたはローカルフォールバックで管理）
  const [members, setMembers] = useState([]);
  const [membersLoaded, setMembersLoaded] = useState(!isFirebaseConfigured);
  const [tasks, setTasks] = useState([]);
  const [notificationLogs, setNotificationLogs] = useState([]);
  const [discordConfig, setDiscordConfig] = useState({
    webhookUrl: '',
    botName: '2508 Task Manager',
    mentionEveryoneOnAll: true
  });
  // 左上のアプリアイコン画像読み込み失敗時（プレビュー環境等）のフォールバック制御
  const [iconLoadFailed, setIconLoadFailed] = useState(false);

  // UI状態
  const [isAdminMode] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('admin') === ADMIN_SECRET_KEY;
    } catch {
      return false;
    }
  });
  const [activeTab, setActiveTab] = useState('my-tasks'); // 'tasks' | 'my-tasks' | 'members' | 'notifications' | 'deploy'
  const [showAllTasksArchive, setShowAllTasksArchive] = useState(false);
  const [showMyTaskArchive, setShowMyTaskArchive] = useState(false);
  const [currentMemberId, setCurrentMemberId] = useState(() => {
    try {
      return localStorage.getItem(CURRENT_MEMBER_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'urgent' | 'mine'
  const [expandedTaskIds, setExpandedTaskIds] = useState({});

  // モーダル状態
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [deleteConfirm, setDeleteConfirm] = useState(null);

  // トースト通知
  const [toasts, setToasts] = useState([]);
  const [isSendingNotice, setIsSendingNotice] = useState(false);
  const [copiedKey, setCopiedKey] = useState(null);

  // メンバー追加/編集フォーム状態
  const [memberForm, setMemberForm] = useState({ name: '', discordUserId: '' });
  const [editingMemberId, setEditingMemberId] = useState(null);
  const [memberFormError, setMemberFormError] = useState('');

  // タスク作成/編集フォーム状態
  const [taskForm, setTaskForm] = useState({
    title: '',
    description: '',
    link: '',
    dueDate: getOffsetDateString(3, DEFAULT_TIMEZONE),
    dueTimezone: DEFAULT_TIMEZONE,
    assigneeType: 'ALL',
    assigneeIds: []
  });
  const [taskFormError, setTaskFormError] = useState('');

  // Discord設定フォームの一時状態
  const [webhookInput, setWebhookInput] = useState('');
  const [botNameInput, setBotNameInput] = useState('2508 Task Manager');
  const [mentionEveryoneInput, setMentionEveryoneInput] = useState(true);

  // --------------------------------------------------------------------------
  // トースト通知ヘルパー
  // --------------------------------------------------------------------------
  const pushToast = useCallback((toast) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [{ id, ...toast }, ...prev].slice(0, 4));
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5500);
  }, []);

  // --------------------------------------------------------------------------
  // Firebase 認証
  // --------------------------------------------------------------------------
  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setAuthReady(true);
      return;
    }

    const initAuth = async () => {
      try {
        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
          await signInWithCustomToken(auth, __initial_auth_token);
        } else {
          await signInAnonymously(auth);
        }
      } catch (err) {
        console.error('Authentication error:', err);
        setSyncError('同期認証に失敗しました。再読み込みしてください。');
      }
    };

    initAuth();

    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });

    return () => unsubscribe();
  }, []);

  // --------------------------------------------------------------------------
  // Firestore リアルタイム購読
  // --------------------------------------------------------------------------
  useEffect(() => {
    if (!isFirebaseConfigured || !db || !user) return;

    // 1. メンバーコレクション購読
    const membersCol = collection(db, 'artifacts', appId, 'public', 'data', 'members');
    const unsubMembers = onSnapshot(
      membersCol,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
        list.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
        setMembers(list);
        setMembersLoaded(true);
      },
      (err) => {
        console.error('Members snapshot error:', err);
        setSyncError('メンバーデータの同期中にエラーが発生しました。');
      }
    );

    // 2. タスクコレクション購読
    const tasksCol = collection(db, 'artifacts', appId, 'public', 'data', 'tasks');
    const unsubTasks = onSnapshot(
      tasksCol,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
        list.sort((a, b) => (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99'));
        setTasks(list);
      },
      (err) => {
        console.error('Tasks snapshot error:', err);
        setSyncError('タスクデータの同期中にエラーが発生しました。');
      }
    );

    // 3. 通知ログコレクション購読
    const logsCol = collection(db, 'artifacts', appId, 'public', 'data', 'notification_logs');
    const unsubLogs = onSnapshot(
      logsCol,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
        list.sort((a, b) => (b.sentAt || '').localeCompare(a.sentAt || ''));
        setNotificationLogs(list);
      },
      (err) => {
        console.error('Notification logs snapshot error:', err);
      }
    );

    // 4. Discord設定ドキュメント購読
    const configDoc = doc(db, 'artifacts', appId, 'public', 'data', 'settings', 'discord_config');
    const unsubConfig = onSnapshot(
      configDoc,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setDiscordConfig((prev) => ({ ...prev, ...data }));
          setWebhookInput(data.webhookUrl || '');
          setBotNameInput(data.botName || '2508 Task Manager');
          setMentionEveryoneInput(data.mentionEveryoneOnAll !== false);
        }
      },
      (err) => {
        console.error('Config snapshot error:', err);
      }
    );

    return () => {
      unsubMembers();
      unsubTasks();
      unsubLogs();
      unsubConfig();
    };
  }, [user]);

  // 操作者の選択状態をブラウザ（localStorage）へ自動保存する
  useEffect(() => {
    try {
      if (currentMemberId) {
        localStorage.setItem(CURRENT_MEMBER_STORAGE_KEY, currentMemberId);
      } else {
        localStorage.removeItem(CURRENT_MEMBER_STORAGE_KEY);
      }
    } catch {
      // シークレットモード等で保存できない環境では無視
    }
  }, [currentMemberId]);

  // メンバー一覧の読み込み完了後、削除されたメンバーが選ばれていた場合のみリセットする
  useEffect(() => {
    if (!membersLoaded) return;
    if (currentMemberId && !members.some((m) => m.id === currentMemberId)) {
      setCurrentMemberId('');
    }
  }, [members, membersLoaded, currentMemberId]);

  // 通常モード時は管理タブを開けないようにガードする
  useEffect(() => {
    if (!isAdminMode && (activeTab === 'notifications' || activeTab === 'deploy')) {
      setActiveTab('my-tasks');
    }
  }, [isAdminMode, activeTab]);

  // --------------------------------------------------------------------------
  // タスク担当者・完了状態の計算ヘルパー
  // --------------------------------------------------------------------------
  const getTargetMembersForTask = useCallback(
    (task) => {
      if (task.assigneeType === 'ALL') {
        return members;
      }
      const ids = Array.isArray(task.assigneeIds) ? task.assigneeIds : [];
      return members.filter((m) => ids.includes(m.id));
    },
    [members]
  );

  const getIncompleteMembersForTask = useCallback(
    (task) => {
      const targets = getTargetMembersForTask(task);
      const completedBy = Array.isArray(task.completedBy) ? task.completedBy : [];
      return targets.filter((m) => !completedBy.includes(m.id));
    },
    [getTargetMembersForTask]
  );

  const isTaskFullyCompleted = useCallback(
    (task) => {
      const targets = getTargetMembersForTask(task);
      if (targets.length === 0) return Boolean(task.manualCompleted);
      const completedBy = Array.isArray(task.completedBy) ? task.completedBy : [];
      return targets.every((m) => completedBy.includes(m.id));
    },
    [getTargetMembersForTask]
  );

  // --------------------------------------------------------------------------
  // Discord Webhook 送信エンジン（ブラウザから直接送信可能・完全無料！）
  // --------------------------------------------------------------------------
  const dispatchDiscordNotification = useCallback(
    async ({ type, task, recipients, mentionText, summaryText, embed, overrideWebhookUrl }) => {
      const sentAt = new Date().toISOString();
      const webhookUrl = (overrideWebhookUrl ?? discordConfig.webhookUrl)?.trim();
      let deliveryMode = 'simulation';
      let deliveryNote = 'アプリ内プレビューのみ（Discord Webhook URL 未設定）';

      if (webhookUrl) {
        try {
          const safeUsername =
            (discordConfig.botName || '2508 Task Manager')
              .replace(/discord|clyde/gi, 'Team')
              .slice(0, 75) || '2508 Task Manager';

          const payload = {
            username: safeUsername,
            content: mentionText ? `${mentionText}\n${summaryText}` : summaryText,
            embeds: embed ? [embed] : []
          };

          const response = await fetch(webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });

          if (response.ok) {
            deliveryMode = 'discord_sent';
            deliveryNote = 'Discordチャンネルへ送信完了！';
          } else {
            deliveryMode = 'discord_error';
            deliveryNote = `Discord送信エラー (HTTP ${response.status})：Webhook URLをご確認ください`;
          }
        } catch (err) {
          console.error('Discord Webhook POST failed:', err);
          deliveryMode = 'discord_error';
          deliveryNote = 'Discordへの接続に失敗しました（URLやネットワークをご確認ください）';
        }
      }

      const recipientSummary =
        recipients && recipients.length > 0
          ? recipients.map((r) => r.name).join('、')
          : task?.assigneeType === 'ALL'
          ? '全員'
          : 'チャンネル全体';

      const logEntry = {
        type, // 'NEW_TASK' | 'REMINDER_3D' | 'REMINDER_1D' | 'TEST'
        taskId: task?.id || '',
        taskTitle: task?.title || 'テスト通知',
        recipientNames: recipientSummary,
        mentionText: mentionText || '',
        message: summaryText,
        deliveryMode,
        deliveryNote,
        sentAt
      };

      if (isFirebaseConfigured && db && user) {
        const logsCol = collection(db, 'artifacts', appId, 'public', 'data', 'notification_logs');
        await addDoc(logsCol, logEntry);
      } else {
        setNotificationLogs((prev) => [{ ...logEntry, id: `local-log-${Date.now()}` }, ...prev]);
      }

      const typeLabel =
        type === 'NEW_TASK'
          ? '新規タスクをDiscordへ通知'
          : type === 'REMINDER_3D'
          ? '3日前リマインドをDiscordへ送信'
          : type === 'REMINDER_1D'
          ? '1日前リマインドをDiscordへ送信'
          : 'Discordテスト通知';

      pushToast({
        variant: deliveryMode === 'discord_error' ? 'error' : 'discord',
        title: typeLabel,
        subtitle: `対象: ${recipientSummary}（${deliveryNote}）`,
        body: summaryText
      });

      return deliveryMode === 'discord_sent';
    },
    [discordConfig, user, pushToast]
  );

  // --------------------------------------------------------------------------
  // 期日3日前・1日前の未完了者リマインダー抽出 & 送信
  // --------------------------------------------------------------------------
  const pendingReminders = useMemo(() => {
    const items = [];
    tasks.forEach((task) => {
      const tz = task.dueTimezone || DEFAULT_TIMEZONE;
      const daysLeft = getDaysUntilDue(task.dueDate, tz);
      if (daysLeft !== 3 && daysLeft !== 1) return;

      const incompleteMembers = getIncompleteMembersForTask(task);
      if (incompleteMembers.length === 0) return;

      const reminderType = daysLeft === 3 ? 'REMINDER_3D' : 'REMINDER_1D';
      const alreadySent =
        daysLeft === 3 ? Boolean(task.reminded3Days) : Boolean(task.reminded1Day);

      items.push({
        task,
        daysLeft,
        reminderType,
        incompleteMembers,
        alreadySent
      });
    });
    return items;
  }, [tasks, getIncompleteMembersForTask]);

  /**
   * 抽出したリマインダー対象へDiscord通知を一括送信する
   */
  const runReminderCheck = async (forceResend = false) => {
    const targetsToSend = pendingReminders.filter((item) => forceResend || !item.alreadySent);
    if (targetsToSend.length === 0) {
      pushToast({
        variant: 'info',
        title: '送信対象のリマインダーはありません',
        body: '現在、未送信の3日前・1日前リマインドはありません。'
      });
      return;
    }

    setIsSendingNotice(true);
    try {
      for (const item of targetsToSend) {
        const { task, daysLeft, reminderType, incompleteMembers } = item;
        const tzInfo = TIMEZONES[task.dueTimezone] || TIMEZONES[DEFAULT_TIMEZONE];
        const mentionText = incompleteMembers.map(formatMemberMention).join(' ');
        const summaryText =
          daysLeft === 1
            ? '🚨 **【明日が期限です！】** 未完了のタスクがあります'
            : '⏰ **【期限3日前リマインド】** 未完了のタスクがあります';

        const fields = [
          {
            name: '📅 期限',
            value: `${task.dueDate} (${tzInfo.flag} ${tzInfo.shortLabel})`,
            inline: true
          },
          {
            name: '⏳ 未完了メンバー',
            value: incompleteMembers.map((m) => m.name).join('、'),
            inline: true
          }
        ];
        if (task.link) {
          fields.push({ name: '🔗 関連リンク', value: normalizeUrl(task.link), inline: false });
        }

        const embed = {
          title: `📌 ${task.title}`,
          description: task.description || '詳細はタスク管理アプリをご確認ください。',
          color: daysLeft === 1 ? 15158332 : 15105570,
          fields
        };

        await dispatchDiscordNotification({
          type: reminderType,
          task,
          recipients: incompleteMembers,
          mentionText,
          summaryText,
          embed
        });

        const flagPatch =
          daysLeft === 3
            ? { reminded3Days: true, reminded3DaysAt: new Date().toISOString() }
            : { reminded1Day: true, reminded1DayAt: new Date().toISOString() };

        if (isFirebaseConfigured && db && user) {
          await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'tasks', task.id), flagPatch);
        } else {
          setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, ...flagPatch } : t)));
        }
      }
    } catch (err) {
      console.error('Run reminder check error:', err);
      pushToast({
        variant: 'error',
        title: 'リマインダー送信中にエラーが発生しました',
        body: '時間をおいて再度お試しください。'
      });
    } finally {
      setIsSendingNotice(false);
    }
  };

  /**
   * Discord Webhook への接続テスト送信
   */
  const sendTestDiscordMessage = async () => {
    const candidateUrl = (webhookInput || discordConfig.webhookUrl || '').trim();
    if (!candidateUrl || !isValidDiscordWebhookUrl(candidateUrl)) {
      pushToast({
        variant: 'error',
        title: '有効な Discord Webhook URL を入力してください',
        body: '「https://discord.com/api/webhooks/...」から始まるURLを入力してからテスト送信してください。'
      });
      return;
    }

    setIsSendingNotice(true);
    try {
      await dispatchDiscordNotification({
        type: 'TEST',
        task: { id: '', title: 'Discord連携テスト' },
        recipients: [],
        mentionText: '',
        summaryText: '✅ **2508 Task Manager からのテスト通知です！**',
        embed: {
          title: '🎉 Discord Webhook 連携に成功しました',
          description:
            'このチャンネルに新規タスク作成時の通知や、期限3日前・1日前の未完了リマインドが届きます。',
          color: 3066993,
          fields: [
            {
              name: '🇺🇸 メサ時間 (MST)',
              value: `${getTodayDateString('America/Phoenix')} ${getCurrentTimeInZone('America/Phoenix')}`,
              inline: true
            },
            {
              name: '🇯🇵 日本時間 (JST)',
              value: `${getTodayDateString('Asia/Tokyo')} ${getCurrentTimeInZone('Asia/Tokyo')}`,
              inline: true
            }
          ]
        },
        overrideWebhookUrl: candidateUrl
      });
    } finally {
      setIsSendingNotice(false);
    }
  };

  // --------------------------------------------------------------------------
  // メンバー登録・編集・削除
  // --------------------------------------------------------------------------
  const handleSaveMember = async (e) => {
    e.preventDefault();
    setMemberFormError('');

    const trimmedName = memberForm.name.trim();
    if (!trimmedName) {
      setMemberFormError('お名前を入力してください。');
      return;
    }

    const normalizedId = normalizeDiscordUserId(memberForm.discordUserId);
    if (!normalizedId.valid) {
      setMemberFormError(
        'Discord ユーザーIDは17〜20桁の数字（または <@ID> 形式）で入力してください。未入力でも登録できます。'
      );
      return;
    }

    try {
      if (editingMemberId) {
        const updatePayload = {
          name: trimmedName,
          discordUserId: normalizedId.value
        };

        if (isFirebaseConfigured && db && user) {
          await updateDoc(
            doc(db, 'artifacts', appId, 'public', 'data', 'members', editingMemberId),
            updatePayload
          );
        } else {
          setMembers((prev) =>
            prev.map((m) => (m.id === editingMemberId ? { ...m, ...updatePayload } : m))
          );
        }

        setEditingMemberId(null);
        setMemberForm({ name: '', discordUserId: '' });
        pushToast({
          variant: 'success',
          title: 'メンバー情報を更新しました',
          body: `${trimmedName} さんの情報を保存しました。`
        });
      } else {
        const newMember = {
          name: trimmedName,
          discordUserId: normalizedId.value,
          color: AVATAR_COLORS[members.length % AVATAR_COLORS.length],
          createdAt: new Date().toISOString()
        };

        let createdId = '';
        if (isFirebaseConfigured && db && user) {
          const mCol = collection(db, 'artifacts', appId, 'public', 'data', 'members');
          const ref = await addDoc(mCol, newMember);
          createdId = ref.id;
        } else {
          createdId = `local-m-${Date.now()}`;
          setMembers((prev) => [...prev, { id: createdId, ...newMember }]);
        }

        if (!currentMemberId && createdId) {
          setCurrentMemberId(createdId);
        }

        setMemberForm({ name: '', discordUserId: '' });
        pushToast({
          variant: 'success',
          title: 'メンバーを登録しました',
          body: `${trimmedName} さんをグループに追加しました。`
        });
      }
    } catch (err) {
      console.error('Save member error:', err);
      setMemberFormError('保存に失敗しました。通信状況をご確認ください。');
    }
  };

  const handleDeleteMember = async (memberId) => {
    try {
      if (isFirebaseConfigured && db && user) {
        await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'members', memberId));
      } else {
        setMembers((prev) => prev.filter((m) => m.id !== memberId));
      }

      if (currentMemberId === memberId) {
        setCurrentMemberId('');
      }
      if (editingMemberId === memberId) {
        setEditingMemberId(null);
        setMemberForm({ name: '', discordUserId: '' });
      }

      pushToast({
        variant: 'info',
        title: 'メンバーを削除しました',
        body: 'メンバーリストから削除されました。'
      });
    } catch (err) {
      console.error('Delete member error:', err);
    }
  };

  // --------------------------------------------------------------------------
  // タスク作成・編集モーダル操作 & 保存
  // --------------------------------------------------------------------------
  const openCreateTaskModal = () => {
    setEditingTask(null);
    setTaskFormError('');
    setTaskForm({
      title: '',
      description: '',
      link: '',
      dueDate: getOffsetDateString(3, DEFAULT_TIMEZONE),
      dueTimezone: DEFAULT_TIMEZONE,
      assigneeType: 'ALL',
      assigneeIds: []
    });
    setIsTaskModalOpen(true);
  };

  const openEditTaskModal = (task) => {
    setEditingTask(task);
    setTaskFormError('');
    setTaskForm({
      title: task.title || '',
      description: task.description || '',
      link: task.link || '',
      dueDate: task.dueDate || getOffsetDateString(3, DEFAULT_TIMEZONE),
      dueTimezone: task.dueTimezone || DEFAULT_TIMEZONE,
      assigneeType: task.assigneeType || 'ALL',
      assigneeIds: Array.isArray(task.assigneeIds) ? task.assigneeIds : []
    });
    setIsTaskModalOpen(true);
  };

  const toggleFormAssignee = (memberId) => {
    setTaskForm((prev) => {
      const currentIds = prev.assigneeType === 'SPECIFIC' ? prev.assigneeIds : [];
      const nextIds = currentIds.includes(memberId)
        ? currentIds.filter((id) => id !== memberId)
        : [...currentIds, memberId];
      return {
        ...prev,
        assigneeType: 'SPECIFIC',
        assigneeIds: nextIds
      };
    });
  };

  const handleSaveTask = async (e) => {
    e.preventDefault();
    setTaskFormError('');

    const trimmedTitle = taskForm.title.trim();
    if (!trimmedTitle) {
      setTaskFormError('タイトルを入力してください。');
      return;
    }
    if (!taskForm.dueDate) {
      setTaskFormError('期限日を選択してください。');
      return;
    }
    if (taskForm.assigneeType === 'SPECIFIC' && taskForm.assigneeIds.length === 0) {
      setTaskFormError('該当者を1名以上選択するか、「全員」を選択してください。');
      return;
    }

    const basePayload = {
      title: trimmedTitle,
      description: taskForm.description.trim(),
      link: taskForm.link.trim(),
      dueDate: taskForm.dueDate,
      dueTimezone: taskForm.dueTimezone || DEFAULT_TIMEZONE,
      assigneeType: taskForm.assigneeType,
      assigneeIds: taskForm.assigneeType === 'ALL' ? [] : taskForm.assigneeIds
    };

    try {
      if (editingTask) {
        const dueChanged =
          editingTask.dueDate !== basePayload.dueDate ||
          (editingTask.dueTimezone || DEFAULT_TIMEZONE) !== basePayload.dueTimezone;
        const updatePayload = dueChanged
          ? { ...basePayload, reminded3Days: false, reminded1Day: false }
          : basePayload;

        if (isFirebaseConfigured && db && user) {
          await updateDoc(
            doc(db, 'artifacts', appId, 'public', 'data', 'tasks', editingTask.id),
            updatePayload
          );
        } else {
          setTasks((prev) =>
            prev.map((t) => (t.id === editingTask.id ? { ...t, ...updatePayload } : t))
          );
        }

        setIsTaskModalOpen(false);
        setEditingTask(null);
        pushToast({
          variant: 'success',
          title: 'タスクを更新しました',
          body: `「${trimmedTitle}」の変更を保存しました。`
        });
      } else {
        const creator = members.find((m) => m.id === currentMemberId);
        const creatorName = creator ? creator.name : 'メンバー';
        const newTaskPayload = {
          ...basePayload,
          completedBy: [],
          manualCompleted: false,
          createdBy: creatorName,
          createdAt: new Date().toISOString(),
          reminded3Days: false,
          reminded1Day: false
        };

        let createdTaskId = '';
        if (isFirebaseConfigured && db && user) {
          const tCol = collection(db, 'artifacts', appId, 'public', 'data', 'tasks');
          const ref = await addDoc(tCol, newTaskPayload);
          createdTaskId = ref.id;
        } else {
          createdTaskId = `local-t-${Date.now()}`;
          setTasks((prev) => [{ id: createdTaskId, ...newTaskPayload }, ...prev]);
        }

        setIsTaskModalOpen(false);

        const createdTask = { id: createdTaskId, ...newTaskPayload };
        const targetMembers =
          createdTask.assigneeType === 'ALL'
            ? members
            : members.filter((m) => createdTask.assigneeIds.includes(m.id));
        const tzInfo = TIMEZONES[createdTask.dueTimezone] || TIMEZONES[DEFAULT_TIMEZONE];

        const mentionText =
          createdTask.assigneeType === 'ALL'
            ? discordConfig.mentionEveryoneOnAll
              ? '@everyone'
              : targetMembers.map(formatMemberMention).join(' ')
            : targetMembers.map(formatMemberMention).join(' ');

        const fields = [
          {
            name: '📅 期限',
            value: `${createdTask.dueDate} (${tzInfo.flag} ${tzInfo.shortLabel})`,
            inline: true
          },
          {
            name: '👥 該当者',
            value:
              createdTask.assigneeType === 'ALL'
                ? '全員'
                : targetMembers.map((m) => m.name).join('、') || '指定なし',
            inline: true
          },
          {
            name: '✍️ 作成者',
            value: creatorName,
            inline: true
          }
        ];
        if (createdTask.link) {
          fields.push({
            name: '🔗 関連リンク',
            value: normalizeUrl(createdTask.link),
            inline: false
          });
        }

        await dispatchDiscordNotification({
          type: 'NEW_TASK',
          task: createdTask,
          recipients: targetMembers,
          mentionText,
          summaryText: '✨ **新しいタスクが追加されました！**',
          embed: {
            title: `📌 ${createdTask.title}`,
            description: createdTask.description || '詳細はタスク管理アプリをご確認ください。',
            color: 5793266,
            fields
          }
        });
      }
    } catch (err) {
      console.error('Save task error:', err);
      setTaskFormError('タスクの保存中にエラーが発生しました。');
    }
  };

  /**
   * 特定メンバーの完了ステータスを切り替える（誤操作防止のため本人のみ許可）
   */
  const toggleMemberTaskCompletion = async (task, memberId) => {
    if (!currentMemberId) {
      pushToast({
        variant: 'info',
        title: '操作者を選択してください',
        body: '画面右上のメニューからご自身の名前を選ぶと、自分の完了ステータスを変更できます。'
      });
      return;
    }

    if (memberId !== currentMemberId) {
      pushToast({
        variant: 'error',
        title: '他のメンバーのステータスは変更できません',
        body: '誤操作防止のため、ご自身の完了ステータスのみ変更できます。'
      });
      return;
    }

    const targets = getTargetMembersForTask(task);
    if (!targets.some((m) => m.id === memberId)) {
      pushToast({
        variant: 'info',
        title: '担当外のタスクです',
        body: 'あなたが該当者に含まれていないタスクのため、完了チェックはできません。'
      });
      return;
    }

    const currentCompleted = Array.isArray(task.completedBy) ? task.completedBy : [];
    const nextCompleted = currentCompleted.includes(memberId)
      ? currentCompleted.filter((id) => id !== memberId)
      : [...currentCompleted, memberId];

    try {
      if (isFirebaseConfigured && db && user) {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'tasks', task.id), {
          completedBy: nextCompleted
        });
      } else {
        setTasks((prev) =>
          prev.map((t) => (t.id === task.id ? { ...t, completedBy: nextCompleted } : t))
        );
      }
    } catch (err) {
      console.error('Toggle completion error:', err);
    }
  };

  /**
   * タスク左側のチェックボタン押下時の処理（全員一括変更を廃止し、自分の分のみ切り替える）
   */
  const handleTaskLeftCheckClick = async (task) => {
    const targets = getTargetMembersForTask(task);
    if (targets.length === 0) {
      const nextManual = !Boolean(task.manualCompleted);
      try {
        if (isFirebaseConfigured && db && user) {
          await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'tasks', task.id), {
            manualCompleted: nextManual
          });
        } else {
          setTasks((prev) =>
            prev.map((t) => (t.id === task.id ? { ...t, manualCompleted: nextManual } : t))
          );
        }
      } catch (err) {
        console.error('Toggle manual task error:', err);
      }
      return;
    }

    if (!currentMemberId) {
      pushToast({
        variant: 'info',
        title: '操作者を選択してください',
        body: '誤操作防止のため、画面右上の「操作者」からご自身の名前を選ぶと自分の完了チェックを付けられます。'
      });
      return;
    }

    await toggleMemberTaskCompletion(task, currentMemberId);
  };

  const handleDeleteTask = async (taskId) => {
    try {
      if (isFirebaseConfigured && db && user) {
        await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'tasks', taskId));
      } else {
        setTasks((prev) => prev.filter((t) => t.id !== taskId));
      }
      pushToast({
        variant: 'info',
        title: 'タスクを削除しました',
        body: 'タスクリストから削除されました。'
      });
    } catch (err) {
      console.error('Delete task error:', err);
    }
  };

  // --------------------------------------------------------------------------
  // Discord Webhook 設定保存
  // --------------------------------------------------------------------------
  const handleSaveDiscordConfig = async (e) => {
    e.preventDefault();
    const trimmedUrl = webhookInput.trim();

    if (trimmedUrl && !isValidDiscordWebhookUrl(trimmedUrl)) {
      pushToast({
        variant: 'error',
        title: 'Webhook URLの形式が正しくありません',
        body: '「https://discord.com/api/webhooks/...」から始まるURLを貼り付けてください。'
      });
      return;
    }

    const payload = {
      webhookUrl: trimmedUrl,
      botName: botNameInput.trim() || '2508 Task Manager',
      mentionEveryoneOnAll: mentionEveryoneInput,
      updatedAt: new Date().toISOString()
    };

    try {
      if (isFirebaseConfigured && db && user) {
        await setDoc(
          doc(db, 'artifacts', appId, 'public', 'data', 'settings', 'discord_config'),
          payload,
          { merge: true }
        );
      } else {
        setDiscordConfig((prev) => ({ ...prev, ...payload }));
      }
      pushToast({
        variant: 'success',
        title: 'Discord連携設定を保存しました',
        body: payload.webhookUrl
          ? 'タスク作成・リマインド時にDiscordへ自動投稿されます！'
          : 'Webhook URLが空のため、アプリ内プレビューモードで動作します。'
      });
    } catch (err) {
      console.error('Save config error:', err);
    }
  };

  // --------------------------------------------------------------------------
  // サンプルデータ投入
  // --------------------------------------------------------------------------
  const loadDemoData = async () => {
    const demoMembers = [
      {
        name: '佐藤 健太',
        discordUserId: '',
        color: AVATAR_COLORS[0],
        createdAt: new Date().toISOString()
      },
      {
        name: '鈴木 美咲',
        discordUserId: '',
        color: AVATAR_COLORS[1],
        createdAt: new Date().toISOString()
      },
      {
        name: '高橋 翔太',
        discordUserId: '',
        color: AVATAR_COLORS[2],
        createdAt: new Date().toISOString()
      }
    ];

    try {
      const createdIds = [];
      if (isFirebaseConfigured && db && user) {
        const mCol = collection(db, 'artifacts', appId, 'public', 'data', 'members');
        for (const m of demoMembers) {
          const ref = await addDoc(mCol, m);
          createdIds.push(ref.id);
        }
      } else {
        demoMembers.forEach((m, i) => {
          const id = `demo-m-${Date.now()}-${i}`;
          createdIds.push(id);
          setMembers((prev) => [...prev, { id, ...m }]);
        });
      }

      const demoTasks = [
        {
          title: '次回定例ミーティングの議題提出',
          description: '各自担当プロジェクトの進捗と課題を共有ドキュメントに追記してください。',
          link: 'https://docs.google.com',
          dueDate: getOffsetDateString(1, 'America/Phoenix'),
          dueTimezone: 'America/Phoenix',
          assigneeType: 'ALL',
          assigneeIds: [],
          completedBy: [createdIds[0]],
          manualCompleted: false,
          createdBy: '佐藤 健太',
          createdAt: new Date().toISOString(),
          reminded3Days: true,
          reminded1Day: false
        },
        {
          title: 'デザイン案の最終レビューと承認',
          description:
            'トップページとモバイル画面のUIデザインを確認し、修正点をコメントしてください。',
          link: 'https://github.com',
          dueDate: getOffsetDateString(3, 'Asia/Tokyo'),
          dueTimezone: 'Asia/Tokyo',
          assigneeType: 'SPECIFIC',
          assigneeIds: [createdIds[1], createdIds[2]],
          completedBy: [],
          manualCompleted: false,
          createdBy: '鈴木 美咲',
          createdAt: new Date().toISOString(),
          reminded3Days: false,
          reminded1Day: false
        },
        {
          title: '備品発注リストの確認',
          description: '今月必要な備品の数量を確認して発注手続きを完了する。',
          link: '',
          dueDate: getOffsetDateString(7, 'America/Phoenix'),
          dueTimezone: 'America/Phoenix',
          assigneeType: 'SPECIFIC',
          assigneeIds: [createdIds[0]],
          completedBy: [createdIds[0]],
          manualCompleted: false,
          createdBy: '高橋 翔太',
          createdAt: new Date().toISOString(),
          reminded3Days: false,
          reminded1Day: false
        }
      ];

      if (isFirebaseConfigured && db && user) {
        const tCol = collection(db, 'artifacts', appId, 'public', 'data', 'tasks');
        for (const t of demoTasks) {
          await addDoc(tCol, t);
        }
      } else {
        setTasks((prev) => [
          ...demoTasks.map((t, i) => ({ id: `demo-t-${Date.now()}-${i}`, ...t })),
          ...prev
        ]);
      }

      if (createdIds[0]) setCurrentMemberId(createdIds[0]);

      pushToast({
        variant: 'success',
        title: 'サンプルデータを読み込みました',
        body: 'メンバー3名と期限1日前・3日前のタスクを追加しました。'
      });
    } catch (err) {
      console.error('Demo data error:', err);
    }
  };

  // --------------------------------------------------------------------------
  // フィルタリング＆ダッシュボード統計
  // --------------------------------------------------------------------------
  const stats = useMemo(() => {
    let completed = 0;
    let incomplete = 0;
    let urgent = 0;

    tasks.forEach((task) => {
      const done = isTaskFullyCompleted(task);
      if (done) {
        completed++;
      } else {
        incomplete++;
        const days = getDaysUntilDue(task.dueDate, task.dueTimezone || DEFAULT_TIMEZONE);
        if (days !== null && days <= 3) urgent++;
      }
    });

    return {
      // 全員が完了したタスクは総タスク数にカウントしない
      total: incomplete,
      completed,
      incomplete,
      urgent
    };
  }, [tasks, isTaskFullyCompleted]);

  // 操作者（マイタスク）専用の未完了・完了アーカイブデータ
  const currentMember = useMemo(
    () => members.find((m) => m.id === currentMemberId) || null,
    [members, currentMemberId]
  );

  const myTasksData = useMemo(() => {
    if (!currentMemberId) {
      return { incomplete: [], completed: [], urgentCount: 0 };
    }
    const incomplete = [];
    const completed = [];
    let urgentCount = 0;

    tasks.forEach((task) => {
      const isAssigned =
        task.assigneeType === 'ALL' ||
        (Array.isArray(task.assigneeIds) && task.assigneeIds.includes(currentMemberId));
      if (!isAssigned) return;

      const isSelfDone =
        Array.isArray(task.completedBy) && task.completedBy.includes(currentMemberId);

      if (isSelfDone) {
        completed.push(task);
      } else {
        incomplete.push(task);
        const days = getDaysUntilDue(task.dueDate, task.dueTimezone || DEFAULT_TIMEZONE);
        if (days !== null && days <= 3) {
          urgentCount++;
        }
      }
    });

    return { incomplete, completed, urgentCount };
  }, [tasks, currentMemberId]);

  // タスクタブ用：進行中タスク一覧と全員完了アーカイブに分離してフィルタリング
  const { activeTasks: filteredActiveTasks, archivedTasks: filteredArchivedTasks } = useMemo(() => {
    const activeTasks = [];
    const archivedTasks = [];
    const normalizedQuery = searchQuery.trim().toLowerCase();

    tasks.forEach((task) => {
      if (normalizedQuery) {
        const matchTitle = (task.title || '').toLowerCase().includes(normalizedQuery);
        const matchDesc = (task.description || '').toLowerCase().includes(normalizedQuery);
        const targetNames = getTargetMembersForTask(task)
          .map((m) => m.name.toLowerCase())
          .join(' ');
        const matchAssignee =
          targetNames.includes(normalizedQuery) ||
          (task.assigneeType === 'ALL' && '全員'.includes(normalizedQuery));
        if (!matchTitle && !matchDesc && !matchAssignee) return;
      }

      if (statusFilter === 'mine' && currentMemberId) {
        const isAssigned =
          task.assigneeType === 'ALL' ||
          (Array.isArray(task.assigneeIds) && task.assigneeIds.includes(currentMemberId));
        if (!isAssigned) return;
      }

      const done = isTaskFullyCompleted(task);
      if (done) {
        archivedTasks.push(task);
        return;
      }

      if (statusFilter === 'urgent') {
        const days = getDaysUntilDue(task.dueDate, task.dueTimezone || DEFAULT_TIMEZONE);
        if (days === null || days > 3) return;
      }

      activeTasks.push(task);
    });

    return { activeTasks, archivedTasks };
  }, [
    tasks,
    statusFilter,
    searchQuery,
    currentMemberId,
    isTaskFullyCompleted,
    getTargetMembersForTask
  ]);

  const copyToClipboard = (text, key) => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch (err) {
      console.error('Copy error:', err);
    }
  };

  // GitHub Actions 自動リマインダー用ワークフローYAMLテンプレート（完全無料・Discord用）
  const githubActionsYaml = `name: Daily Discord Task Reminder

on:
  schedule:
    # アリゾナ州メサ時間 朝9:00 (MST UTC-7 = UTC 16:00) に実行
    - cron: '0 16 * * *'
    # 日本時間 朝9:00 (JST UTC+9 = UTC 0:00) に実行
    - cron: '0 0 * * *'
  workflow_dispatch: # GitHub画面から手動実行も可能

jobs:
  send-discord-reminders:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4
      - name: Setup Node
        uses: actions/setup-node@v4
        with:
          node-version: 20
      - name: Check tasks & send Discord reminders
        env:
          DISCORD_WEBHOOK_URL: \${{ secrets.DISCORD_WEBHOOK_URL }}
          FIREBASE_SERVICE_ACCOUNT: \${{ secrets.FIREBASE_SERVICE_ACCOUNT }}
        run: |
          npm install firebase-admin
          node scripts/check-reminders.js`;

  const reminderScriptJs = `// scripts/check-reminders.js (GitHub Actionsから毎日無料実行・Discord通知版)
import admin from 'firebase-admin';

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
  const appId = '${appId}'; // ← ご自身の src/App.jsx 内の appId と合わせてください
  const webhookUrl = process.env.DISCORD_WEBHOOK_URL;
  if (!webhookUrl) throw new Error('DISCORD_WEBHOOK_URL が未設定です');

  const membersSnap = await db.collection(\`artifacts/\${appId}/public/data/members\`).get();
  const members = membersSnap.docs.map(d => ({ id: d.id, ...d.data() }));

  const tasksSnap = await db.collection(\`artifacts/\${appId}/public/data/tasks\`).get();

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
      .map(mb => (mb.discordUserId ? \`<@\${mb.discordUserId}>\` : \`@\${mb.name}\`))
      .join(' ');

    const header = diffDays === 1
      ? '🚨 **【明日が期限です！】** 未完了のタスクがあります'
      : '⏰ **【期限3日前リマインド】** 未完了のタスクがあります';

    const fields = [
      { name: '📅 期限', value: \`\${task.dueDate} (\${tzLabel})\`, inline: true },
      { name: '⏳ 未完了メンバー', value: incomplete.map(mb => mb.name).join('、'), inline: true }
    ];
    if (task.link) {
      const url = /^https?:\\/\\//i.test(task.link) ? task.link : \`https://\${task.link}\`;
      fields.push({ name: '🔗 関連リンク', value: url, inline: false });
    }

    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: '2508 Task Manager',
        content: \`\${mentions}\\n\${header}\`,
        embeds: [{
          title: \`📌 \${task.title}\`,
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
});`;

  // --------------------------------------------------------------------------
  // 期限バッジのスタイル計算
  // --------------------------------------------------------------------------
  const renderDueDateBadge = (dueDateStr, completed, dueTimezone = DEFAULT_TIMEZONE) => {
    const tzInfo = TIMEZONES[dueTimezone] || TIMEZONES[DEFAULT_TIMEZONE];
    const days = getDaysUntilDue(dueDateStr, tzInfo.id);
    const dateWithTz = `${dueDateStr} ${tzInfo.badgeLabel}`;

    if (completed) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
          <CheckCircle2 className="w-3.5 h-3.5" />
          完了済み ({dateWithTz})
        </span>
      );
    }
    if (days === null) return null;
    if (days < 0) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
          <AlertCircle className="w-3.5 h-3.5" />
          期限超過 {Math.abs(days)}日 ({dateWithTz})
        </span>
      );
    }
    if (days === 0) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-100 text-rose-800 border border-rose-300 animate-pulse">
          <Clock className="w-3.5 h-3.5" />
          今日が期限！ ({dateWithTz})
        </span>
      );
    }
    if (days === 1) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-300">
          <Bell className="w-3.5 h-3.5" />
          あと1日・リマインド対象 ({dateWithTz})
        </span>
      );
    }
    if (days <= 3) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-orange-50 text-orange-700 border border-orange-200">
          <Clock className="w-3.5 h-3.5" />
          あと{days}日{days === 3 ? '・リマインド対象' : ''} ({dateWithTz})
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200">
        <Calendar className="w-3.5 h-3.5" />
        あと{days}日 ({dateWithTz})
      </span>
    );
  };

  const unsentReminderCount = pendingReminders.filter((r) => !r.alreadySent).length;

  /**
   * タスクタブ用のタスクカード描画ヘルパー（進行中リスト・全員完了アーカイブ共通）
   */
  const renderTaskCard = (task) => {
    const targets = getTargetMembersForTask(task);
    const completedBy = Array.isArray(task.completedBy) ? task.completedBy : [];
    const completedCount = targets.filter((m) => completedBy.includes(m.id)).length;
    const fullyDone = isTaskFullyCompleted(task);
    const isExpanded = Boolean(expandedTaskIds[task.id]);
    const progressPercent =
      targets.length > 0
        ? Math.round((completedCount / targets.length) * 100)
        : fullyDone
        ? 100
        : 0;

    const isCurrentMemberAssigned =
      currentMemberId && targets.some((m) => m.id === currentMemberId);
    const isCurrentMemberDone = currentMemberId && completedBy.includes(currentMemberId);

    return (
      <div
        key={task.id}
        className={`bg-white rounded-2xl border transition-all duration-200 ${
          fullyDone
            ? 'border-slate-200/80 bg-white/90 opacity-85 hover:opacity-100'
            : 'border-slate-200/90 shadow-sm hover:shadow-md hover:border-indigo-200'
        }`}
      >
        <div className="p-4 sm:p-5">
          <div className="flex items-start gap-3.5">
            {targets.length === 0 || isCurrentMemberAssigned ? (
              <button
                onClick={() => handleTaskLeftCheckClick(task)}
                title={
                  targets.length === 0
                    ? fullyDone
                      ? '未完了に戻す'
                      : '完了にする'
                    : isCurrentMemberDone
                    ? '自分の完了を取り消す'
                    : '自分の分を完了にする'
                }
                className={`mt-0.5 shrink-0 transition-transform active:scale-90 ${
                  (targets.length === 0 ? fullyDone : isCurrentMemberDone)
                    ? 'text-emerald-500 hover:text-emerald-600'
                    : 'text-slate-300 hover:text-indigo-500'
                }`}
              >
                {(targets.length === 0 ? fullyDone : isCurrentMemberDone) ? (
                  <CheckCircle2 className="w-6 h-6" />
                ) : (
                  <Circle className="w-6 h-6" />
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (!currentMemberId) {
                    handleTaskLeftCheckClick(task);
                  }
                }}
                disabled={Boolean(currentMemberId)}
                title={
                  !currentMemberId
                    ? '右上で自分の名前を選択すると完了チェックできます'
                    : fullyDone
                    ? '全員完了済み（自分は担当外）'
                    : '進行中（自分は担当外のため変更不可）'
                }
                className={`mt-0.5 shrink-0 ${
                  currentMemberId ? 'cursor-default opacity-75' : 'cursor-pointer hover:opacity-80'
                } ${fullyDone ? 'text-emerald-500' : 'text-slate-200'}`}
              >
                {fullyDone ? (
                  <CheckCircle2 className="w-6 h-6" />
                ) : (
                  <Circle className="w-6 h-6" />
                )}
              </button>
            )}

            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-1.5">
                {renderDueDateBadge(task.dueDate, fullyDone, task.dueTimezone)}
                {task.assigneeType === 'ALL' ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                    <Users className="w-3.5 h-3.5" />
                    全員対象
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                    <UserCheck className="w-3.5 h-3.5" />
                    担当 {targets.length}名
                  </span>
                )}
                {(task.reminded3Days || task.reminded1Day) && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#5865F2]/10 text-[#5865F2] border border-[#5865F2]/25">
                    <MessageSquare className="w-3 h-3" />
                    {task.reminded1Day ? '1日前通知済' : '3日前通知済'}
                  </span>
                )}
              </div>

              <h3
                className={`text-base sm:text-lg font-bold leading-snug break-words ${
                  fullyDone ? 'line-through text-slate-400' : 'text-slate-900'
                }`}
              >
                {task.title}
              </h3>

              {task.description && (
                <p className="text-sm text-slate-600 mt-1.5 whitespace-pre-line leading-relaxed">
                  {task.description}
                </p>
              )}

              {task.link && (
                <div className="mt-2.5">
                  <a
                    href={normalizeUrl(task.link)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-indigo-600 hover:text-indigo-800 bg-indigo-50/70 hover:bg-indigo-100/70 px-3 py-1.5 rounded-lg transition-colors max-w-full"
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{task.link}</span>
                  </a>
                </div>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={() => openEditTaskModal(task)}
                className="p-2 rounded-xl text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
                title="編集"
              >
                <Edit3 className="w-4 h-4" />
              </button>
              <button
                onClick={() =>
                  setDeleteConfirm({
                    type: 'task',
                    id: task.id,
                    label: task.title
                  })
                }
                className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                title="削除"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          {targets.length > 0 && (
            <div className="mt-4 pt-3.5 border-t border-slate-100">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-slate-500 mr-1">
                    担当進捗 ({completedCount}/{targets.length}):
                  </span>
                  {targets.map((member) => {
                    const isDone = completedBy.includes(member.id);
                    const isSelf = currentMemberId === member.id;
                    const chipContent = (
                      <>
                        <span
                          className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold text-white ${
                            isDone ? 'bg-emerald-500' : member.color || 'bg-indigo-500'
                          }`}
                        >
                          {isDone ? <Check className="w-3 h-3" /> : member.name.slice(0, 1)}
                        </span>
                        <span>{member.name}</span>
                        {isSelf && <span className="text-[10px] opacity-75">(自分)</span>}
                      </>
                    );

                    if (isSelf) {
                      return (
                        <button
                          key={member.id}
                          onClick={() => toggleMemberTaskCompletion(task, member.id)}
                          title="クリックで自分の完了ステータスを切り替え"
                          className={`inline-flex items-center gap-1.5 pl-1.5 pr-2.5 py-1 rounded-full text-xs font-bold border transition-all ring-2 ring-offset-1 ${
                            isDone
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-300 ring-emerald-200 hover:bg-emerald-100'
                              : 'bg-indigo-50/70 text-indigo-800 border-indigo-300 ring-indigo-200 hover:bg-indigo-100'
                          }`}
                        >
                          {chipContent}
                        </button>
                      );
                    }

                    return (
                      <span
                        key={member.id}
                        title={`${member.name}（${isDone ? '完了' : '未完了'}・他のメンバーのため変更不可）`}
                        className={`inline-flex items-center gap-1.5 pl-1.5 pr-2.5 py-1 rounded-full text-xs font-medium border select-none cursor-default ${
                          isDone
                            ? 'bg-emerald-50/70 text-emerald-700 border-emerald-200/80'
                            : 'bg-slate-50 text-slate-500 border-slate-200/80'
                        }`}
                      >
                        {chipContent}
                      </span>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2 ml-auto">
                  {isCurrentMemberAssigned && (
                    <button
                      onClick={() => toggleMemberTaskCompletion(task, currentMemberId)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                        isCurrentMemberDone
                          ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                          : 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      {isCurrentMemberDone ? '自分は完了済み' : '自分を完了にする'}
                    </button>
                  )}
                  <button
                    onClick={() =>
                      setExpandedTaskIds((prev) => ({
                        ...prev,
                        [task.id]: !prev[task.id]
                      }))
                    }
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                    title="詳細情報"
                  >
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="mt-2.5 w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    progressPercent === 100 ? 'bg-emerald-500' : 'bg-indigo-500'
                  }`}
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              {isExpanded && (
                <div className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-500 flex flex-wrap gap-x-6 gap-y-1.5">
                  <span>作成者: {task.createdBy || 'メンバー'}</span>
                  <span>作成日時: {formatDateTime(task.createdAt)}</span>
                  <span>
                    未完了リマインド対象:{' '}
                    {getIncompleteMembersForTask(task).length > 0
                      ? getIncompleteMembersForTask(task)
                          .map((m) => `${m.name}${m.discordUserId ? ' (メンション有)' : ''}`)
                          .join('、')
                      : 'なし（全員完了）'}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  // ==========================================================================
  // レンダリング
  // ==========================================================================
  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 font-sans selection:bg-indigo-100 selection:text-indigo-900 pb-20 md:pb-10">
      {/* ====================================================================
          トースト通知エリア
      ==================================================================== */}
      <div className="fixed top-4 right-4 z-50 flex flex-col gap-2.5 w-[calc(100vw-2rem)] max-w-sm pointer-events-none">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto rounded-2xl shadow-xl border p-4 transition-all duration-300 backdrop-blur-md ${
              toast.variant === 'discord'
                ? 'bg-[#313338]/95 text-white border-[#5865F2]/60'
                : toast.variant === 'error'
                ? 'bg-rose-50 text-rose-900 border-rose-200'
                : toast.variant === 'success'
                ? 'bg-white text-slate-800 border-emerald-200'
                : 'bg-white text-slate-800 border-slate-200'
            }`}
          >
            <div className="flex items-start gap-3">
              <div
                className={`p-2 rounded-xl shrink-0 ${
                  toast.variant === 'discord'
                    ? 'bg-[#5865F2] text-white'
                    : toast.variant === 'error'
                    ? 'bg-rose-100 text-rose-600'
                    : toast.variant === 'success'
                    ? 'bg-emerald-100 text-emerald-600'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {toast.variant === 'discord' ? (
                  <Hash className="w-4 h-4" />
                ) : toast.variant === 'error' ? (
                  <AlertCircle className="w-4 h-4" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold truncate">{toast.title}</p>
                  <button
                    onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
                    className="opacity-60 hover:opacity-100 p-0.5"
                    aria-label="閉じる"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                {toast.subtitle && (
                  <p
                    className={`text-xs mt-0.5 truncate ${
                      toast.variant === 'discord' ? 'text-indigo-300' : 'text-slate-500'
                    }`}
                  >
                    {toast.subtitle}
                  </p>
                )}
                {toast.body && (
                  <p
                    className={`text-xs mt-1.5 whitespace-pre-line leading-relaxed ${
                      toast.variant === 'discord'
                        ? 'text-slate-200 bg-[#2B2D31] p-2 rounded-lg'
                        : 'text-slate-600'
                    }`}
                  >
                    {toast.body}
                  </p>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* ====================================================================
          ヘッダーナビゲーション
      ==================================================================== */}
      <header className="sticky top-0 z-30 bg-white/85 backdrop-blur-lg border-b border-slate-200/80">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          {/* ブランドロゴ（public/apple-touch-icon.png を読み込み、未配置環境では飛行機×チェックSVGを表示） */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl overflow-hidden shadow-md shadow-indigo-200 shrink-0 bg-gradient-to-tr from-[#0B1D4A] via-[#1D4ED8] to-[#38BDF8]">
              {!iconLoadFailed ? (
                <img
                  src="./apple-touch-icon.png?v=2"
                  alt="2508 Task Manager"
                  onError={() => setIconLoadFailed(true)}
                  className="w-full h-full object-cover block"
                />
              ) : (
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 512 512"
                  className="w-full h-full block"
                  aria-label="2508 Task Manager"
                >
                  <defs>
                    <linearGradient id="navIconBg" x1="0%" y1="100%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#0B1D4A" />
                      <stop offset="52%" stopColor="#1D4ED8" />
                      <stop offset="100%" stopColor="#38BDF8" />
                    </linearGradient>
                    <linearGradient id="navIconCheck" x1="0%" y1="100%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#34D399" />
                      <stop offset="100%" stopColor="#FFFFFF" />
                    </linearGradient>
                  </defs>
                  <rect width="512" height="512" fill="url(#navIconBg)" />
                  <circle
                    cx="256"
                    cy="256"
                    r="196"
                    fill="none"
                    stroke="rgba(255,255,255,0.22)"
                    strokeWidth="6"
                    strokeDasharray="16 16"
                  />
                  <path
                    d="M 106 276 L 204 374 L 360 176"
                    fill="none"
                    stroke="url(#navIconCheck)"
                    strokeWidth="38"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <g transform="translate(384, 146) rotate(39) scale(1.25)">
                    <path
                      d="M 0 -58 C 6 -58 10 -46 10 -32 L 10 -12 L 56 16 C 60 18 60 24 55 26 L 10 14 L 10 38 L 27 50 C 30 52 29 56 25 56 L 0 49 L -25 56 C -29 56 -30 52 -27 50 L -10 38 L -10 14 L -55 26 C -60 24 -60 18 -56 16 L -10 -12 L -10 -32 C -10 -46 -6 -58 0 -58 Z"
                      fill="#FFFFFF"
                    />
                  </g>
                </svg>
              )}
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 truncate">
                2508 Task Manager
              </h1>
              <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                <span
                  className={`w-2 h-2 rounded-full ${
                    isFirebaseConfigured && user ? 'bg-emerald-500' : 'bg-amber-400'
                  }`}
                />
                <span className="truncate">
                  {isFirebaseConfigured && user ? '複数端末リアルタイム同期中' : 'ローカルプレビュー'}
                </span>
                {isAdminMode && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold">
                    <ShieldCheck className="w-3 h-3" />
                    管理者モード
                  </span>
                )}
                {isAdminMode && discordConfig.webhookUrl && (
                  <span className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#5865F2]/10 text-[#5865F2] font-bold">
                    Discord連携中
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* デスクトップタブ */}
          <nav className="hidden md:flex items-center bg-slate-100/90 p-1 rounded-xl border border-slate-200/60">
            {[
              {
                id: 'my-tasks',
                label: 'マイタスク',
                icon: UserCheck,
                badge: currentMemberId ? myTasksData.incomplete.length : null,
                badgeUrgent: myTasksData.urgentCount > 0
              },
              { id: 'tasks', label: 'タスク', icon: CheckCircle2 },
              { id: 'members', label: 'メンバー', icon: Users, badge: members.length },
              ...(isAdminMode
                ? [
                    {
                      id: 'notifications',
                      label: 'Discord・リマインド',
                      icon: MessageSquare,
                      badge: unsentReminderCount > 0 ? unsentReminderCount : null,
                      badgeUrgent: unsentReminderCount > 0
                    },
                    { id: 'deploy', label: '連携・設定', icon: GitBranch }
                  ]
                : [])
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-semibold transition-all ${
                    isActive
                      ? 'bg-white text-indigo-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{tab.label}</span>
                  {tab.badge !== undefined && tab.badge !== null && (
                    <span
                      className={`px-1.5 py-0.5 text-[11px] rounded-full font-bold ${
                        tab.badgeUrgent
                          ? 'bg-rose-500 text-white'
                          : isActive
                          ? 'bg-indigo-100 text-indigo-700'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* 操作メンバー切り替えセレクター */}
          <div className="flex items-center gap-2">
            <div className="relative">
              <select
                value={currentMemberId}
                onChange={(e) => setCurrentMemberId(e.target.value)}
                aria-label="操作するメンバーを選択"
                className="appearance-none bg-slate-100 hover:bg-slate-200/70 text-slate-700 text-xs sm:text-sm font-semibold pl-3 pr-8 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors max-w-[140px] sm:max-w-[180px] truncate cursor-pointer"
              >
                <option value="">操作者: ゲスト</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    👤 {m.name}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>
        </div>
      </header>

      {/* エラーバナー */}
      {syncError && (
        <div className="max-w-6xl mx-auto px-4 sm:px-6 mt-4">
          <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-xl px-4 py-3 text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{syncError}</span>
          </div>
        </div>
      )}

      {/* ====================================================================
          メインコンテンツ
      ==================================================================== */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6">
        {!authReady ? (
          <div className="flex flex-col items-center justify-center py-24 text-slate-500 gap-3">
            <RefreshCw className="w-8 h-8 animate-spin text-indigo-500" />
            <p className="text-sm font-medium">グループデータを同期しています...</p>
          </div>
        ) : (
          <>
            {/* ==============================================================
                TAB 1: タスク管理ダッシュボード
            ============================================================== */}
            {activeTab === 'tasks' && (
              <div className="space-y-6">
                {/* Discord Webhook 未設定時の案内バー（管理者モードのみ表示） */}
                {isAdminMode && !discordConfig.webhookUrl && (
                  <div className="bg-[#5865F2]/10 border border-[#5865F2]/30 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start sm:items-center gap-3">
                      <div className="p-2 rounded-xl bg-[#5865F2] text-white shrink-0">
                        <Hash className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-900">
                          Discord Webhook URL を設定すると、無料でリアルタイム通知が届きます
                        </p>
                        <p className="text-xs text-slate-600">
                          「連携・設定」タブにDiscordチャンネルのWebhook URLを貼るだけで完了します（サーバー不要・完全無料）。
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={() => setActiveTab('deploy')}
                      className="px-4 py-2 rounded-xl bg-[#5865F2] hover:bg-[#4752C4] text-white text-xs sm:text-sm font-bold transition-all shadow-sm shrink-0"
                    >
                      Discordを設定する
                    </button>
                  </div>
                )}

                {/* 初期空状態オンボーディングバナー */}
                {members.length === 0 && tasks.length === 0 && (
                  <div className="bg-gradient-to-br from-[#5865F2] via-indigo-600 to-violet-700 rounded-3xl p-6 sm:p-8 text-white shadow-xl shadow-indigo-200/70">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                      <div className="space-y-2 max-w-xl">
                        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 text-xs font-semibold backdrop-blur-sm">
                          <Sparkles className="w-3.5 h-3.5" />
                          完全無料・Discord通知対応グループタスク管理
                        </div>
                        <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight">
                          まずはメンバーを登録して、タスクを共有しましょう
                        </h2>
                        <p className="text-indigo-100 text-sm leading-relaxed">
                          メンバーの名前とDiscordユーザーIDを登録すると、タスク作成時や期限3日前・1日前の未完了リマインド時に、Discord上でメンション付きの通知が届きます。
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 shrink-0">
                        <button
                          onClick={() => setActiveTab('members')}
                          className="px-5 py-3 rounded-xl bg-white text-indigo-700 font-bold text-sm hover:bg-indigo-50 transition-all shadow-md flex items-center gap-2"
                        >
                          <Users className="w-4 h-4" />
                          メンバーを登録する
                        </button>
                        <button
                          onClick={loadDemoData}
                          className="px-5 py-3 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 font-semibold text-sm transition-all flex items-center gap-2"
                        >
                          <Sparkles className="w-4 h-4" />
                          サンプルデータで試す
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* リマインダー対象タスクがある場合のクイック通知バー（管理者モードのみ表示） */}
                {isAdminMode && unsentReminderCount > 0 && (
                  <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start sm:items-center gap-3">
                      <div className="p-2 rounded-xl bg-amber-100 text-amber-700 shrink-0">
                        <Bell className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-amber-900">
                          期限3日前・1日前の未完了リマインド対象が {unsentReminderCount} 件あります
                        </p>
                        <p className="text-xs text-amber-700">
                          完了していない担当メンバーへメンション付きでDiscordリマインダーを送信できます。
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={() => runReminderCheck(false)}
                      disabled={isSendingNotice}
                      className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs sm:text-sm font-bold transition-all shadow-sm flex items-center justify-center gap-2 shrink-0 disabled:opacity-60"
                    >
                      <Send className="w-4 h-4" />
                      今すぐDiscordへリマインド送信
                    </button>
                  </div>
                )}

                {/* 操作者がゲスト状態の場合の誤操作防止ガイド */}
                {!currentMemberId && members.length > 0 && (
                  <div className="bg-indigo-50/80 border border-indigo-200/80 rounded-2xl px-4 py-3 flex items-center gap-2.5 text-xs sm:text-sm text-indigo-900">
                    <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0" />
                    <span>
                      誤操作防止のため、自分のタスクに完了チェックを付けるには<strong>画面右上の「操作者」</strong>からご自身の名前を選択してください。
                    </span>
                  </div>
                )}

                {/* 統計サマリーカード（全員完了済みは総タスクにカウントしない） */}
                <div className="grid grid-cols-3 gap-3 sm:gap-4">
                  <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm">
                    <p className="text-xs font-semibold text-indigo-600">
                      総タスク{' '}
                      <span className="hidden sm:inline text-slate-400 font-medium">
                        （全員完了除く）
                      </span>
                    </p>
                    <p className="text-2xl sm:text-3xl font-extrabold text-indigo-700 mt-1">
                      {stats.total}
                    </p>
                  </div>
                  <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm">
                    <p className="text-xs font-semibold text-amber-600">期限3日以内・超過</p>
                    <p className="text-2xl sm:text-3xl font-extrabold text-amber-600 mt-1">
                      {stats.urgent}
                    </p>
                  </div>
                  <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm">
                    <p className="text-xs font-semibold text-emerald-600">全員完了アーカイブ</p>
                    <p className="text-2xl sm:text-3xl font-extrabold text-emerald-600 mt-1">
                      {stats.completed}
                    </p>
                  </div>
                </div>

                {/* コントロールバー */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
                    <div className="relative flex-1 max-w-md">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="タスク名・詳細・担当者で検索..."
                        className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                      />
                    </div>

                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
                      {[
                        { id: 'all', label: 'すべて' },
                        { id: 'urgent', label: '期限間近' },
                        ...(currentMemberId ? [{ id: 'mine', label: '自分の担当' }] : [])
                      ].map((f) => (
                        <button
                          key={f.id}
                          onClick={() => setStatusFilter(f.id)}
                          className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                            statusFilter === f.id
                              ? 'bg-slate-900 text-white shadow-sm'
                              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    onClick={openCreateTaskModal}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#5865F2] to-violet-600 hover:from-[#4752C4] hover:to-violet-700 text-white font-bold text-sm shadow-md shadow-indigo-200 transition-all flex items-center justify-center gap-2 shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    新しいタスクを追加
                  </button>
                </div>

                {/* 進行中タスクカードリスト */}
                {filteredActiveTasks.length === 0 ? (
                  <div className="bg-white rounded-3xl border border-dashed border-slate-300 p-12 text-center">
                    <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
                      <CheckCircle2 className="w-6 h-6" />
                    </div>
                    <p className="text-base font-bold text-slate-700">
                      {stats.completed > 0 && statusFilter === 'all' && !searchQuery.trim()
                        ? '進行中のタスクはありません！'
                        : '表示できる進行中のタスクがありません'}
                    </p>
                    <p className="text-sm text-slate-500 mt-1">
                      {stats.completed > 0 && statusFilter === 'all' && !searchQuery.trim()
                        ? 'すべてのタスクが全員完了しています（下のアーカイブから確認できます）。'
                        : '「新しいタスクを追加」ボタンからタスクを作成しましょう。'}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    {filteredActiveTasks.map((task) => renderTaskCard(task))}
                  </div>
                )}

                {/* 下部：全員完了済みアーカイブ（折りたたみで隠せる） */}
                <div className="pt-2">
                  <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-sm">
                    <button
                      type="button"
                      onClick={() => setShowAllTasksArchive((prev) => !prev)}
                      className="w-full px-5 py-4 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors text-left"
                    >
                      <div className="flex items-center gap-2.5">
                        <div className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600">
                          <CheckCircle2 className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="text-sm font-extrabold text-slate-700">
                            全員完了済みアーカイブ
                          </span>
                          <span className="ml-2 px-2 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-600">
                            {filteredArchivedTasks.length}件
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                        <span>{showAllTasksArchive ? '隠す' : '表示する'}</span>
                        {showAllTasksArchive ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </div>
                    </button>

                    {showAllTasksArchive && (
                      <div className="border-t border-slate-100 p-4 sm:p-5 bg-slate-50/60 space-y-3">
                        {filteredArchivedTasks.length === 0 ? (
                          <p className="text-xs sm:text-sm text-slate-400 text-center py-4">
                            全員が完了したアーカイブタスクはまだありません。
                          </p>
                        ) : (
                          filteredArchivedTasks.map((task) => renderTaskCard(task))
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ==============================================================
                TAB 1.5: マイタスク（操作者の未完了タスク＋折りたたみ完了アーカイブ）
            ============================================================== */}
            {activeTab === 'my-tasks' && (
              <div className="space-y-6">
                {!currentMember ? (
                  /* 操作者未選択時のクイック選択カード */
                  <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-6 sm:p-10 text-center space-y-5">
                    <div className="w-14 h-14 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
                      <UserCheck className="w-7 h-7" />
                    </div>
                    <div className="space-y-1.5 max-w-md mx-auto">
                      <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
                        ご自身の名前を選択してください
                      </h2>
                      <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
                        操作者を選ぶと、自分が担当している未完了タスクだけが表示されます（一度選ぶとこの端末に記憶されます）。
                      </p>
                    </div>

                    {members.length === 0 ? (
                      <button
                        onClick={() => setActiveTab('members')}
                        className="px-5 py-2.5 rounded-xl bg-[#5865F2] hover:bg-[#4752C4] text-white font-bold text-sm shadow-sm transition-all inline-flex items-center gap-2"
                      >
                        <Users className="w-4 h-4" />
                        メンバータブで名前を登録する
                      </button>
                    ) : (
                      <div className="flex flex-wrap items-center justify-center gap-2.5 max-w-xl mx-auto pt-1">
                        {members.map((member) => (
                          <button
                            key={member.id}
                            onClick={() => setCurrentMemberId(member.id)}
                            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 text-slate-800 hover:text-indigo-700 font-bold text-sm transition-all shadow-sm"
                          >
                            <span
                              className={`w-6 h-6 rounded-full ${
                                member.color || 'bg-indigo-500'
                              } text-white text-xs font-bold flex items-center justify-center`}
                            >
                              {member.name.slice(0, 1)}
                            </span>
                            {member.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    {/* マイタスク ヘッダーサマリー */}
                    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-center gap-3.5">
                        <div
                          className={`w-12 h-12 rounded-2xl ${
                            currentMember.color || 'bg-indigo-500'
                          } text-white font-extrabold text-lg flex items-center justify-center shrink-0 shadow-sm`}
                        >
                          {currentMember.name.slice(0, 1)}
                        </div>
                        <div>
                          <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                            {currentMember.name} さんのマイタスク
                          </h2>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 mt-0.5">
                            <span>
                              未完了:{' '}
                              <strong className="text-indigo-600">
                                {myTasksData.incomplete.length}件
                              </strong>
                            </span>
                            {myTasksData.urgentCount > 0 && (
                              <span>
                                期限3日以内・超過:{' '}
                                <strong className="text-amber-600">
                                  {myTasksData.urgentCount}件
                                </strong>
                              </span>
                            )}
                            <span>
                              完了アーカイブ:{' '}
                              <strong className="text-emerald-600">
                                {myTasksData.completed.length}件
                              </strong>
                            </span>
                          </div>
                        </div>
                      </div>

                      <button
                        onClick={openCreateTaskModal}
                        className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#5865F2] to-violet-600 hover:from-[#4752C4] hover:to-violet-700 text-white font-bold text-xs sm:text-sm shadow-sm transition-all flex items-center justify-center gap-2 shrink-0"
                      >
                        <Plus className="w-4 h-4" />
                        新しいタスクを追加
                      </button>
                    </div>

                    {/* 未完了のマイタスク一覧 */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between px-1">
                        <h3 className="text-sm font-extrabold text-slate-700 flex items-center gap-2">
                          <Clock className="w-4 h-4 text-indigo-500" />
                          未完了のタスク（{myTasksData.incomplete.length}件）
                        </h3>
                        <span className="text-xs text-slate-400">期限が近い順</span>
                      </div>

                      {myTasksData.incomplete.length === 0 ? (
                        <div className="bg-white rounded-3xl border border-dashed border-emerald-300 bg-emerald-50/30 p-10 text-center">
                          <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto mb-3">
                            <Sparkles className="w-6 h-6" />
                          </div>
                          <p className="text-base font-bold text-slate-800">
                            未完了のタスクはありません！
                          </p>
                          <p className="text-xs sm:text-sm text-slate-500 mt-1">
                            担当しているタスクはすべて完了しています。おつかれさまでした！
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {myTasksData.incomplete.map((task) => {
                            const targets = getTargetMembersForTask(task);
                            const completedBy = Array.isArray(task.completedBy)
                              ? task.completedBy
                              : [];
                            const completedCount = targets.filter((m) =>
                              completedBy.includes(m.id)
                            ).length;

                            return (
                              <div
                                key={task.id}
                                className="bg-white rounded-2xl border border-slate-200/90 shadow-sm hover:shadow-md hover:border-indigo-200 transition-all p-4 sm:p-5"
                              >
                                <div className="flex items-start gap-3.5">
                                  <button
                                    onClick={() =>
                                      toggleMemberTaskCompletion(task, currentMember.id)
                                    }
                                    title="自分の分を完了にしてアーカイブへ移す"
                                    className="mt-0.5 shrink-0 text-slate-300 hover:text-emerald-500 transition-all active:scale-90"
                                  >
                                    <Circle className="w-6 h-6" />
                                  </button>

                                  <div className="flex-1 min-w-0">
                                    <div className="flex flex-wrap items-center gap-2 mb-1.5">
                                      {renderDueDateBadge(task.dueDate, false, task.dueTimezone)}
                                      {task.assigneeType === 'ALL' ? (
                                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                          <Users className="w-3.5 h-3.5" />
                                          全員対象 ({completedCount}/{targets.length}完了)
                                        </span>
                                      ) : (
                                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                                          <UserCheck className="w-3.5 h-3.5" />
                                          担当 {targets.length}名 ({completedCount}/{targets.length}完了)
                                        </span>
                                      )}
                                    </div>

                                    <h4 className="text-base sm:text-lg font-bold text-slate-900 leading-snug break-words">
                                      {task.title}
                                    </h4>

                                    {task.description && (
                                      <p className="text-sm text-slate-600 mt-1.5 whitespace-pre-line leading-relaxed">
                                        {task.description}
                                      </p>
                                    )}

                                    {task.link && (
                                      <div className="mt-2.5">
                                        <a
                                          href={normalizeUrl(task.link)}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-indigo-600 hover:text-indigo-800 bg-indigo-50/70 hover:bg-indigo-100/70 px-3 py-1.5 rounded-lg transition-colors max-w-full"
                                        >
                                          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                                          <span className="truncate">{task.link}</span>
                                        </a>
                                      </div>
                                    )}

                                    <div className="mt-3.5 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                                      <span className="text-xs text-slate-400">
                                        作成者: {task.createdBy || 'メンバー'}
                                      </span>
                                      <button
                                        onClick={() =>
                                          toggleMemberTaskCompletion(task, currentMember.id)
                                        }
                                        className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-emerald-600 text-white text-xs font-bold shadow-sm transition-colors flex items-center gap-1.5"
                                      >
                                        <Check className="w-3.5 h-3.5" />
                                        完了にする
                                      </button>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      onClick={() => openEditTaskModal(task)}
                                      className="p-2 rounded-xl text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
                                      title="編集"
                                    >
                                      <Edit3 className="w-4 h-4" />
                                    </button>
                                    <button
                                      onClick={() =>
                                        setDeleteConfirm({
                                          type: 'task',
                                          id: task.id,
                                          label: task.title
                                        })
                                      }
                                      className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                                      title="削除"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* 下部：完了済みアーカイブ（折りたたみで隠せる） */}
                    <div className="pt-2">
                      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-sm">
                        <button
                          type="button"
                          onClick={() => setShowMyTaskArchive((prev) => !prev)}
                          className="w-full px-5 py-4 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors text-left"
                        >
                          <div className="flex items-center gap-2.5">
                            <div className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600">
                              <CheckCircle2 className="w-4 h-4" />
                            </div>
                            <div>
                              <span className="text-sm font-extrabold text-slate-700">
                                完了済みアーカイブ
                              </span>
                              <span className="ml-2 px-2 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-600">
                                {myTasksData.completed.length}件
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                            <span>{showMyTaskArchive ? '隠す' : '表示する'}</span>
                            {showMyTaskArchive ? (
                              <ChevronUp className="w-4 h-4" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                          </div>
                        </button>

                        {showMyTaskArchive && (
                          <div className="border-t border-slate-100 p-4 sm:p-5 bg-slate-50/50 space-y-2.5">
                            {myTasksData.completed.length === 0 ? (
                              <p className="text-xs sm:text-sm text-slate-400 text-center py-4">
                                完了済みのアーカイブタスクはまだありません。
                              </p>
                            ) : (
                              myTasksData.completed.map((task) => {
                                const targets = getTargetMembersForTask(task);
                                const completedBy = Array.isArray(task.completedBy)
                                  ? task.completedBy
                                  : [];
                                const completedCount = targets.filter((m) =>
                                  completedBy.includes(m.id)
                                ).length;
                                const allDone = completedCount === targets.length;

                                return (
                                  <div
                                    key={task.id}
                                    className="bg-white/90 rounded-xl border border-slate-200/80 p-3.5 sm:p-4 flex items-start gap-3 opacity-85 hover:opacity-100 transition-opacity"
                                  >
                                    <button
                                      onClick={() =>
                                        toggleMemberTaskCompletion(task, currentMember.id)
                                      }
                                      title="未完了に戻す"
                                      className="mt-0.5 shrink-0 text-emerald-500 hover:text-amber-500 transition-colors"
                                    >
                                      <CheckCircle2 className="w-5 h-5" />
                                    </button>

                                    <div className="flex-1 min-w-0">
                                      <div className="flex flex-wrap items-center gap-2 mb-1">
                                        {renderDueDateBadge(task.dueDate, true, task.dueTimezone)}
                                        <span
                                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                                            allDone
                                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                              : 'bg-slate-100 text-slate-600 border-slate-200'
                                          }`}
                                        >
                                          全体進捗 {completedCount}/{targets.length}
                                        </span>
                                      </div>

                                      <h4 className="text-sm sm:text-base font-bold text-slate-500 line-through break-words">
                                        {task.title}
                                      </h4>

                                      {task.description && (
                                        <p className="text-xs text-slate-400 mt-1 line-clamp-2 whitespace-pre-line">
                                          {task.description}
                                        </p>
                                      )}

                                      {task.link && (
                                        <div className="mt-2">
                                          <a
                                            href={normalizeUrl(task.link)}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-500 hover:text-indigo-700 max-w-full"
                                          >
                                            <ExternalLink className="w-3 h-3 shrink-0" />
                                            <span className="truncate">{task.link}</span>
                                          </a>
                                        </div>
                                      )}
                                    </div>

                                    <button
                                      onClick={() =>
                                        toggleMemberTaskCompletion(task, currentMember.id)
                                      }
                                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-bold shrink-0 transition-colors"
                                    >
                                      未完了に戻す
                                    </button>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* ==============================================================
                TAB 2: メンバー管理（名前・DiscordユーザーID登録）
            ============================================================== */}
            {activeTab === 'members' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-5">
                  <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-5 sm:p-6 sticky top-24">
                    <div className="flex items-center gap-2.5 mb-4">
                      <div className="p-2 rounded-xl bg-[#5865F2]/10 text-[#5865F2]">
                        <Users className="w-5 h-5" />
                      </div>
                      <div>
                        <h2 className="text-base font-extrabold text-slate-900">
                          {editingMemberId ? 'メンバー情報を編集' : '新しいメンバーを登録'}
                        </h2>
                        <p className="text-xs text-slate-500">
                          DiscordユーザーIDを入れると個別にメンションが届きます
                        </p>
                      </div>
                    </div>

                    <form onSubmit={handleSaveMember} className="space-y-4">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1.5">
                          お名前 <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="text"
                          value={memberForm.name}
                          onChange={(e) =>
                            setMemberForm((prev) => ({ ...prev, name: e.target.value }))
                          }
                          placeholder="例：山田 太郎"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1.5">
                          Discord ユーザーID（任意・個別メンション用）
                        </label>
                        <div className="relative">
                          <AtSign className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={memberForm.discordUserId}
                            onChange={(e) =>
                              setMemberForm((prev) => ({
                                ...prev,
                                discordUserId: e.target.value
                              }))
                            }
                            placeholder="例：123456789012345678"
                            className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1.5 leading-relaxed">
                          Discordアプリの設定＞詳細設定で「開発者モード」をオンにし、自分のアイコンをタップ→「ユーザーIDをコピー」した18桁前後の数字を貼ります（未入力でも名前表示で通知されます）。
                        </p>
                      </div>

                      {memberFormError && (
                        <div className="text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2.5 flex items-center gap-2">
                          <AlertCircle className="w-4 h-4 shrink-0" />
                          {memberFormError}
                        </div>
                      )}

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="submit"
                          className="flex-1 py-2.5 px-4 rounded-xl bg-[#5865F2] hover:bg-[#4752C4] text-white font-bold text-sm shadow-sm transition-all flex items-center justify-center gap-2"
                        >
                          {editingMemberId ? (
                            <Check className="w-4 h-4" />
                          ) : (
                            <Plus className="w-4 h-4" />
                          )}
                          {editingMemberId ? '変更を保存' : 'メンバーを登録'}
                        </button>
                        {editingMemberId && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMemberId(null);
                              setMemberForm({ name: '', discordUserId: '' });
                              setMemberFormError('');
                            }}
                            className="py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm transition-colors"
                          >
                            キャンセル
                          </button>
                        )}
                      </div>
                    </form>
                  </div>
                </div>

                {/* 登録済みメンバー一覧 */}
                <div className="lg:col-span-7 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-extrabold text-slate-900">
                      登録済みメンバー（{members.length}名）
                    </h2>
                    {members.length === 0 && (
                      <button
                        onClick={loadDemoData}
                        className="text-xs font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-1"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        サンプルデータを追加
                      </button>
                    )}
                  </div>

                  {members.length === 0 ? (
                    <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center">
                      <Users className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                      <p className="text-sm font-bold text-slate-600">
                        まだメンバーが登録されていません
                      </p>
                      <p className="text-xs text-slate-500 mt-1">
                        左のフォームから名前とDiscordユーザーIDを登録してください。
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      {members.map((member) => {
                        const incompleteCount = tasks.filter((t) => {
                          const assigned =
                            t.assigneeType === 'ALL' ||
                            (Array.isArray(t.assigneeIds) && t.assigneeIds.includes(member.id));
                          const done =
                            Array.isArray(t.completedBy) && t.completedBy.includes(member.id);
                          return assigned && !done;
                        }).length;

                        const isCurrent = currentMemberId === member.id;

                        return (
                          <div
                            key={member.id}
                            className={`bg-white rounded-2xl border p-4 transition-all ${
                              isCurrent
                                ? 'border-indigo-300 ring-2 ring-indigo-100'
                                : 'border-slate-200/90 shadow-sm'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-center gap-3 min-w-0">
                                <div
                                  className={`w-11 h-11 rounded-2xl ${
                                    member.color || 'bg-indigo-500'
                                  } text-white font-extrabold text-base flex items-center justify-center shrink-0 shadow-sm`}
                                >
                                  {member.name.slice(0, 1)}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <p className="font-bold text-slate-900 truncate">
                                      {member.name}
                                    </p>
                                    {isCurrent && (
                                      <span className="px-1.5 py-0.5 text-[10px] font-bold bg-indigo-100 text-indigo-700 rounded-md">
                                        自分
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5 truncate">
                                    <AtSign className="w-3 h-3 shrink-0" />
                                    {member.discordUserId ? (
                                      <span className="text-[#5865F2] font-semibold">
                                        ID: {member.discordUserId}
                                      </span>
                                    ) : (
                                      <span className="text-slate-400">Discord ID 未設定</span>
                                    )}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-1">
                                <button
                                  onClick={() => {
                                    setEditingMemberId(member.id);
                                    setMemberForm({
                                      name: member.name,
                                      discordUserId: member.discordUserId || ''
                                    });
                                    setMemberFormError('');
                                  }}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50"
                                  title="編集"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={() =>
                                    setDeleteConfirm({
                                      type: 'member',
                                      id: member.id,
                                      label: member.name
                                    })
                                  }
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                                  title="削除"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>

                            <div className="mt-3.5 pt-3 border-t border-slate-100 flex items-center justify-between">
                              <span className="text-xs font-semibold text-slate-600">
                                未完了タスク:{' '}
                                <strong
                                  className={
                                    incompleteCount > 0 ? 'text-indigo-600' : 'text-emerald-600'
                                  }
                                >
                                  {incompleteCount}件
                                </strong>
                              </span>
                              {!isCurrent && (
                                <button
                                  onClick={() => setCurrentMemberId(member.id)}
                                  className="text-xs font-bold text-indigo-600 hover:text-indigo-800"
                                >
                                  この人で操作する
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ==============================================================
                TAB 3: Discord通知・リマインダーセンター（管理者モード限定）
            ============================================================== */}
            {isAdminMode && activeTab === 'notifications' && (
              <div className="space-y-6">
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-5 sm:p-6">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-100">
                    <div>
                      <div className="flex items-center gap-2">
                        <Bell className="w-5 h-5 text-[#5865F2]" />
                        <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                          期日3日前・1日前 Discordリマインダーチェック
                        </h2>
                      </div>
                      <p className="text-xs sm:text-sm text-slate-500 mt-1">
                        各タスクの基準タイムゾーン（🇺🇸 メサ: {getTodayDateString('America/Phoenix')} / 🇯🇵 日本: {getTodayDateString('Asia/Tokyo')}）で期日が3日後・1日後の未完了者を自動抽出しています。
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      <button
                        onClick={() => runReminderCheck(false)}
                        disabled={isSendingNotice || unsentReminderCount === 0}
                        className="px-4 py-2.5 rounded-xl bg-[#5865F2] hover:bg-[#4752C4] disabled:bg-slate-200 disabled:text-slate-400 text-white font-bold text-xs sm:text-sm shadow-sm transition-all flex items-center gap-2"
                      >
                        <Send className="w-4 h-4" />
                        未送信分をDiscord送信 ({unsentReminderCount}件)
                      </button>
                      {pendingReminders.length > 0 && unsentReminderCount === 0 && (
                        <button
                          onClick={() => runReminderCheck(true)}
                          disabled={isSendingNotice}
                          className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs sm:text-sm transition-all flex items-center gap-2"
                        >
                          <RefreshCw className="w-4 h-4" />
                          テスト再送信
                        </button>
                      )}
                    </div>
                  </div>

                  {pendingReminders.length === 0 ? (
                    <div className="py-8 text-center">
                      <p className="text-sm font-bold text-slate-600">
                        現在、期日3日前または1日前の未完了タスクはありません
                      </p>
                      <p className="text-xs text-slate-400 mt-1">
                        各タイムゾーン基準で1日後または3日後に期限を迎える未完了タスクがここに自動表示されます。
                      </p>
                    </div>
                  ) : (
                    <div className="mt-4 space-y-3">
                      {pendingReminders.map((item) => {
                        const tzInfo =
                          TIMEZONES[item.task.dueTimezone] || TIMEZONES[DEFAULT_TIMEZONE];
                        return (
                          <div
                            key={`${item.task.id}-${item.daysLeft}`}
                            className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                                    item.daysLeft === 1
                                      ? 'bg-rose-100 text-rose-700'
                                      : 'bg-amber-100 text-amber-800'
                                  }`}
                                >
                                  期日{item.daysLeft}日前
                                </span>
                                <span className="text-sm font-bold text-slate-900">
                                  {item.task.title}
                                </span>
                                <span className="text-xs text-slate-500">
                                  (期限: {item.task.dueDate} {tzInfo.badgeLabel})
                                </span>
                              </div>
                              <p className="text-xs text-slate-600">
                                未完了のメンション対象:{' '}
                                <span className="font-semibold text-slate-800">
                                  {item.incompleteMembers
                                    .map(
                                      (m) =>
                                        `${m.name}${m.discordUserId ? ' (ID登録済)' : ''}`
                                    )
                                    .join('、')}
                                </span>
                              </p>
                            </div>

                            <div className="shrink-0">
                              {item.alreadySent ? (
                                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-700">
                                  <Check className="w-3.5 h-3.5" />
                                  送信済み
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800">
                                  <Clock className="w-3.5 h-3.5" />
                                  送信待ち
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Discord通知履歴ログ */}
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-5 sm:p-6">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2">
                      <MessageSquare className="w-5 h-5 text-[#5865F2]" />
                      <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                        Discord通知履歴（{notificationLogs.length}件）
                      </h2>
                    </div>
                    <span
                      className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                        discordConfig.webhookUrl
                          ? 'bg-[#5865F2]/10 text-[#5865F2]'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {discordConfig.webhookUrl
                        ? 'Discord実送信モード'
                        : 'プレビューモード（Webhook未設定）'}
                    </span>
                  </div>

                  {notificationLogs.length === 0 ? (
                    <div className="py-10 text-center text-slate-400">
                      <Hash className="w-9 h-9 mx-auto mb-2 opacity-50" />
                      <p className="text-sm font-semibold text-slate-600">
                        まだDiscord通知履歴がありません
                      </p>
                      <p className="text-xs mt-1">
                        新しいタスクを作成するか、リマインダーを送信するとここに記録されます。
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3 max-h-[500px] overflow-y-auto pr-1">
                      {notificationLogs.map((log) => (
                        <div
                          key={log.id}
                          className="p-4 rounded-xl border border-slate-200/80 bg-slate-50/70 hover:bg-white transition-colors"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                                  log.type === 'NEW_TASK'
                                    ? 'bg-[#5865F2]/15 text-[#5865F2]'
                                    : log.type === 'REMINDER_1D'
                                    ? 'bg-rose-100 text-rose-700'
                                    : log.type === 'TEST'
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {log.type === 'NEW_TASK'
                                  ? '新規タスク通知'
                                  : log.type === 'REMINDER_1D'
                                  ? '1日前リマインド'
                                  : log.type === 'TEST'
                                  ? 'テスト通知'
                                  : '3日前リマインド'}
                              </span>
                              <span className="text-sm font-bold text-slate-800">
                                {log.taskTitle}
                              </span>
                              <span className="text-xs text-slate-500">
                                対象: {log.recipientNames}
                              </span>
                            </div>
                            <span className="text-xs text-slate-400">
                              {formatDateTime(log.sentAt)}
                            </span>
                          </div>
                          <p className="text-xs sm:text-sm text-slate-700 whitespace-pre-line bg-white p-3 rounded-lg border border-slate-100">
                            {log.message}
                          </p>
                          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-500">
                            <ShieldCheck
                              className={`w-3.5 h-3.5 ${
                                log.deliveryMode === 'discord_sent'
                                  ? 'text-emerald-500'
                                  : log.deliveryMode === 'discord_error'
                                  ? 'text-rose-500'
                                  : 'text-amber-500'
                              }`}
                            />
                            <span>{log.deliveryNote}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ==============================================================
                TAB 4: Discord Webhook 設定 & GitHub Actions 自動リマインド（管理者モード限定）
            ============================================================== */}
            {isAdminMode && activeTab === 'deploy' && (
              <div className="space-y-6">
                {/* 管理者専用URLの確認・コピーカード */}
                <div className="bg-amber-50/80 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start sm:items-center gap-3">
                    <div className="p-2 rounded-xl bg-amber-100 text-amber-700 shrink-0">
                      <ShieldCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-amber-900">
                        管理者モードで表示中です
                      </p>
                      <p className="text-xs text-amber-800">
                        通常のURLで開いたメンバーには「マイタスク」「タスク」「メンバー」の3タブのみが表示されます。この管理者URLはご自身だけでブックマークしてください。
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(window.location.href, 'adminUrl')}
                    className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-all flex items-center justify-center gap-1.5 shrink-0"
                  >
                    {copiedKey === 'adminUrl' ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        URLをコピーしました
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        管理者URLをコピー
                      </>
                    )}
                  </button>
                </div>

                {/* Discord Webhook 連携設定 */}
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-5 sm:p-6">
                  <div className="flex items-center gap-2.5 mb-4">
                    <div className="p-2 rounded-xl bg-[#5865F2] text-white">
                      <Settings className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                        Discord Webhook 連携設定（完全無料）
                      </h2>
                      <p className="text-xs text-slate-500">
                        Discordチャンネルの「連携サービス ＞ ウェブフック」からURLをコピーして貼るだけで、タスク作成時に即座に通知が届きます。
                      </p>
                    </div>
                  </div>

                  <form onSubmit={handleSaveDiscordConfig} className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="md:col-span-2">
                        <label className="block text-xs font-bold text-slate-700 mb-1.5">
                          Discord Webhook URL
                        </label>
                        <input
                          type="url"
                          value={webhookInput}
                          onChange={(e) => setWebhookInput(e.target.value)}
                          placeholder="https://discord.com/api/webhooks/1234567890/xxxxxxxx..."
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1.5">
                          Discord上の通知Bot名
                        </label>
                        <input
                          type="text"
                          value={botNameInput}
                          onChange={(e) => setBotNameInput(e.target.value)}
                          placeholder="2508 Task Manager"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                    </div>

                    <label className="flex items-center gap-2.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={mentionEveryoneInput}
                        onChange={(e) => setMentionEveryoneInput(e.target.checked)}
                        className="w-4 h-4 rounded text-[#5865F2] focus:ring-indigo-500"
                      />
                      <span className="text-xs sm:text-sm font-semibold text-slate-700">
                        該当者が「全員」の新規タスクでは <code className="px-1.5 py-0.5 rounded bg-slate-100 text-[#5865F2]">@everyone</code> で通知する（オフにすると各メンバーID宛にメンション）
                      </span>
                    </label>

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button
                        type="submit"
                        className="px-5 py-2.5 rounded-xl bg-[#5865F2] hover:bg-[#4752C4] text-white font-bold text-sm shadow-sm transition-all flex items-center gap-2"
                      >
                        <Check className="w-4 h-4" />
                        連携設定を保存
                      </button>
                      <button
                        type="button"
                        onClick={sendTestDiscordMessage}
                        disabled={isSendingNotice}
                        className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-sm shadow-sm transition-all flex items-center gap-2"
                      >
                        <Send className="w-4 h-4" />
                        Discordへテスト送信する
                      </button>
                    </div>
                  </form>
                </div>

                {/* GitHub Actions 自動リマインド設定コード */}
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-5 sm:p-6 space-y-5">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-xl bg-slate-900 text-white">
                      <GitBranch className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                        GitHub Actions 毎日自動リマインダー設定（完全無料）
                      </h2>
                      <p className="text-xs text-slate-500">
                        アプリを閉じていても、メサ時間（MST）朝9:00・日本時間（JST）朝9:00に未完了メンバーへ自動でDiscordメンションを送ります。
                      </p>
                    </div>
                  </div>

                  {/* 1. YAML */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-slate-700">
                        1. <code className="px-1.5 py-0.5 rounded bg-slate-100">.github/workflows/discord-reminder.yml</code>
                      </p>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(githubActionsYaml, 'yaml')}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition-colors"
                      >
                        {copiedKey === 'yaml' ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            コピー済み
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            コピー
                          </>
                        )}
                      </button>
                    </div>
                    <pre className="bg-slate-900 text-slate-100 text-xs p-4 rounded-xl overflow-x-auto leading-relaxed">
                      <code>{githubActionsYaml}</code>
                    </pre>
                  </div>

                  {/* 2. JS */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-slate-700">
                        2. <code className="px-1.5 py-0.5 rounded bg-slate-100">scripts/check-reminders.js</code>
                      </p>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(reminderScriptJs, 'script')}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition-colors"
                      >
                        {copiedKey === 'script' ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            コピー済み
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            コピー
                          </>
                        )}
                      </button>
                    </div>
                    <pre className="bg-slate-900 text-slate-100 text-xs p-4 rounded-xl overflow-x-auto max-h-80 leading-relaxed">
                      <code>{reminderScriptJs}</code>
                    </pre>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </main>

      {/* ====================================================================
          モバイル用ボトムナビゲーションバー
      ==================================================================== */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-lg border-t border-slate-200 px-2 py-1.5 flex items-center justify-around">
        {[
          {
            id: 'my-tasks',
            label: 'マイタスク',
            icon: UserCheck,
            badge: currentMemberId ? myTasksData.incomplete.length : null,
            badgeUrgent: myTasksData.urgentCount > 0
          },
          { id: 'tasks', label: 'タスク', icon: CheckCircle2 },
          { id: 'members', label: 'メンバー', icon: Users, badge: members.length },
          ...(isAdminMode
            ? [
                {
                  id: 'notifications',
                  label: 'Discord通知',
                  icon: MessageSquare,
                  badge: unsentReminderCount > 0 ? unsentReminderCount : null,
                  badgeUrgent: unsentReminderCount > 0
                },
                { id: 'deploy', label: '連携設定', icon: GitBranch }
              ]
            : [])
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`relative flex flex-col items-center gap-1 px-2 py-1.5 rounded-xl transition-colors ${
                isActive ? 'text-[#5865F2]' : 'text-slate-500'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-bold">{tab.label}</span>
              {tab.badge !== undefined && tab.badge !== null && tab.badge > 0 && (
                <span
                  className={`absolute top-0.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full text-[10px] font-bold flex items-center justify-center ${
                    tab.badgeUrgent ? 'bg-rose-500 text-white' : 'bg-indigo-100 text-indigo-700'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* ====================================================================
          タスク作成 / 編集モーダル
      ==================================================================== */}
      {isTaskModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm overflow-y-auto">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-lg my-8 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">
                  {editingTask ? 'タスクを編集' : '新しいタスクを作成'}
                </h2>
                {!editingTask && (
                  <p className="text-xs text-[#5865F2] font-medium mt-0.5 flex items-center gap-1">
                    <Hash className="w-3.5 h-3.5" />
                    作成するとDiscordチャンネルへ自動でメンション通知が届きます
                  </p>
                )}
              </div>
              <button
                onClick={() => setIsTaskModalOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveTask} className="p-6 space-y-4 max-h-[78vh] overflow-y-auto">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  タイトル <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={taskForm.title}
                  onChange={(e) => setTaskForm((prev) => ({ ...prev, title: e.target.value }))}
                  placeholder="例：イベント会場の予約確認"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">詳細</label>
                <textarea
                  rows={3}
                  value={taskForm.description}
                  onChange={(e) =>
                    setTaskForm((prev) => ({ ...prev, description: e.target.value }))
                  }
                  placeholder="タスクの具体的な内容や注意点を入力してください..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    関連リンク（URL）
                  </label>
                  <div className="relative">
                    <ExternalLink className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={taskForm.link}
                      onChange={(e) => setTaskForm((prev) => ({ ...prev, link: e.target.value }))}
                      placeholder="https://..."
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    期限日 <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    value={taskForm.dueDate}
                    onChange={(e) =>
                      setTaskForm((prev) => ({ ...prev, dueDate: e.target.value }))
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              {/* 期限の基準タイムゾーン選択 */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5 text-indigo-500" />
                    期限の基準タイムゾーン <span className="text-rose-500">*</span>
                  </label>
                  <span className="text-[11px] text-slate-400">
                    現在: {getCurrentTimeInZone(taskForm.dueTimezone)}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {Object.values(TIMEZONES).map((tz) => {
                    const isSelected = taskForm.dueTimezone === tz.id;
                    return (
                      <button
                        key={tz.id}
                        type="button"
                        onClick={() => setTaskForm((prev) => ({ ...prev, dueTimezone: tz.id }))}
                        className={`px-3.5 py-2.5 rounded-xl border-2 text-left transition-all flex items-center justify-between gap-2 ${
                          isSelected
                            ? 'border-indigo-600 bg-indigo-50/70 text-indigo-900'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold truncate">
                            {tz.flag} {tz.label}
                          </p>
                          <p className="text-[11px] opacity-70 mt-0.5">
                            今日: {getTodayDateString(tz.id)}
                          </p>
                        </div>
                        {isSelected && (
                          <CheckCircle2 className="w-4 h-4 text-indigo-600 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 該当者選択 */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2">
                  該当者 <span className="text-rose-500">*</span>
                </label>

                <button
                  type="button"
                  onClick={() =>
                    setTaskForm((prev) => ({
                      ...prev,
                      assigneeType: 'ALL',
                      assigneeIds: []
                    }))
                  }
                  className={`w-full mb-2.5 px-4 py-3 rounded-xl border-2 text-left flex items-center justify-between transition-all ${
                    taskForm.assigneeType === 'ALL'
                      ? 'border-indigo-600 bg-indigo-50/70 text-indigo-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`p-1.5 rounded-lg ${
                        taskForm.assigneeType === 'ALL'
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      <Users className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-sm font-bold">全員（メンバー全員が対象）</p>
                      <p className="text-[11px] opacity-75">
                        登録中のメンバー {members.length}名全員にDiscord通知・各自の完了管理を行います
                      </p>
                    </div>
                  </div>
                  {taskForm.assigneeType === 'ALL' && (
                    <CheckCircle2 className="w-5 h-5 text-indigo-600 shrink-0" />
                  )}
                </button>

                {members.length === 0 ? (
                  <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-3">
                    メンバーが未登録です。「全員」のまま作成するか、メンバータブからメンバーを登録してください。
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold text-slate-500">
                      または、特定のメンバーを選択（複数選択可）:
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {members.map((member) => {
                        const selected =
                          taskForm.assigneeType === 'SPECIFIC' &&
                          taskForm.assigneeIds.includes(member.id);
                        return (
                          <button
                            key={member.id}
                            type="button"
                            onClick={() => toggleFormAssignee(member.id)}
                            className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold border transition-all ${
                              selected
                                ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                                : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-300'
                            }`}
                          >
                            <span
                              className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                                selected
                                  ? 'bg-white/20 text-white'
                                  : `${member.color || 'bg-indigo-500'} text-white`
                              }`}
                            >
                              {selected ? <Check className="w-3 h-3" /> : member.name.slice(0, 1)}
                            </span>
                            {member.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {taskFormError && (
                <div className="text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  {taskFormError}
                </div>
              )}

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsTaskModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm transition-colors"
                >
                  キャンセル
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#5865F2] to-violet-600 hover:from-[#4752C4] hover:to-violet-700 text-white font-bold text-sm shadow-md shadow-indigo-200 transition-all flex items-center gap-2"
                >
                  {editingTask ? <Check className="w-4 h-4" /> : <Send className="w-4 h-4" />}
                  {editingTask ? '変更を保存' : '作成してDiscord通知'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====================================================================
          削除確認モーダル
      ==================================================================== */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-sm p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-rose-100 text-rose-600">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900">削除の確認</h3>
                <p className="text-xs text-slate-500">この操作は元に戻せません。</p>
              </div>
            </div>
            <p className="text-sm text-slate-700">
              「<strong className="text-slate-900">{deleteConfirm.label}</strong>
              」を削除してもよろしいですか？
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                onClick={() => setDeleteConfirm(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold"
              >
                キャンセル
              </button>
              <button
                onClick={() => {
                  if (deleteConfirm.type === 'task') {
                    handleDeleteTask(deleteConfirm.id);
                  } else {
                    handleDeleteMember(deleteConfirm.id);
                  }
                  setDeleteConfirm(null);
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold shadow-sm"
              >
                削除する
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}