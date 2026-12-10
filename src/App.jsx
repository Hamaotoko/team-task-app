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
  Phone,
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
  Smartphone,
  ShieldCheck,
  Globe
} from 'lucide-react';

// ============================================================================
// Firebase 初期化（環境変数が提供されている場合にリアルタイム同期を有効化）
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
 * サポートする電話番号の国番号定義
 */
const COUNTRY_CODES = [
  { code: '+1', label: '🇺🇸 +1 (アメリカ)', placeholder: '例：555-123-4567' },
  { code: '+81', label: '🇯🇵 +81 (日本)', placeholder: '例：090-1234-5678' }
];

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
 * 戻り値: 0 = 今日、1 = 明日（1日前）、3 = 3日後（3日前）、負数 = 期限超過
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
 * アメリカ (+1) または 日本 (+81) の電話番号を検証し、
 * 見やすい統一形式と E.164 形式に正規化する
 */
const normalizePhoneNumber = (rawInput, countryCode = '+1') => {
  if (!rawInput) return { valid: false, formatted: '', e164: '', countryCode };
  const trimmed = rawInput.trim();
  const digitsOnly = trimmed.replace(/\D/g, '');

  if (countryCode === '+1') {
    // 先頭に + がある場合、+1 以外はエラー
    if (trimmed.startsWith('+') && !/^\+1(?:\D|$)/.test(trimmed)) {
      return { valid: false, formatted: '', e164: '', countryCode };
    }
    let national10 = '';
    if (digitsOnly.length === 10) {
      national10 = digitsOnly;
    } else if (digitsOnly.length === 11 && digitsOnly.startsWith('1')) {
      national10 = digitsOnly.slice(1);
    } else {
      return { valid: false, formatted: '', e164: '', countryCode };
    }

    const area = national10.slice(0, 3);
    const prefix = national10.slice(3, 6);
    const line = national10.slice(6, 10);
    return {
      valid: true,
      formatted: `+1-${area}-${prefix}-${line}`,
      e164: `+1${national10}`,
      countryCode: '+1'
    };
  }

  if (countryCode === '+81') {
    // 先頭に + がある場合、+81 以外はエラー
    if (trimmed.startsWith('+') && !/^\+81(?:\D|$)/.test(trimmed)) {
      return { valid: false, formatted: '', e164: '', countryCode };
    }

    let national = '';
    if (digitsOnly.startsWith('81') && (digitsOnly.length === 11 || digitsOnly.length === 12)) {
      // +819012345678 / 8109012345678 などの入力
      national = digitsOnly.slice(2);
      if (national.startsWith('0') && (national.length === 10 || national.length === 11)) {
        national = national.slice(1);
      }
    } else if (digitsOnly.startsWith('0') && (digitsOnly.length === 10 || digitsOnly.length === 11)) {
      // 国内形式（090-1234-5678 / 03-1234-5678）→ 国際形式のため先頭 0 を除去
      national = digitsOnly.slice(1);
    } else if (!digitsOnly.startsWith('0') && (digitsOnly.length === 9 || digitsOnly.length === 10)) {
      // 先頭 0 抜き入力（90-1234-5678 / 3-1234-5678）
      national = digitsOnly;
    } else {
      return { valid: false, formatted: '', e164: '', countryCode };
    }

    if (national.length !== 9 && national.length !== 10) {
      return { valid: false, formatted: '', e164: '', countryCode };
    }

    let formatted = '';
    if (national.length === 10) {
      // 携帯・IP電話など（例: +81-90-1234-5678）
      formatted = `+81-${national.slice(0, 2)}-${national.slice(2, 6)}-${national.slice(6, 10)}`;
    } else if (national.startsWith('3') || national.startsWith('6')) {
      // 東京03・大阪06など（例: +81-3-1234-5678）
      formatted = `+81-${national.slice(0, 1)}-${national.slice(1, 5)}-${national.slice(5, 9)}`;
    } else {
      // その他固定電話（例: +81-45-123-4567）
      formatted = `+81-${national.slice(0, 2)}-${national.slice(2, 5)}-${national.slice(5, 9)}`;
    }

    return {
      valid: true,
      formatted,
      e164: `+81${national}`,
      countryCode: '+81'
    };
  }

  return { valid: false, formatted: '', e164: '', countryCode };
};

/**
 * 保存済みの電話番号をSMS API向けのE.164形式（+1... / +81...）に変換する
 */
const toE164Phone = (phone) => {
  if (!phone) return '';
  const trimmed = phone.trim();
  const detectedCode = trimmed.startsWith('+81') ? '+81' : '+1';
  const parsed = normalizePhoneNumber(trimmed, detectedCode);
  return parsed.valid ? parsed.e164 : phone;
};

/**
 * 保存済みの電話番号をフォーム編集用に国番号とローカル番号へ分解する
 */
const splitPhoneForForm = (phone) => {
  if (!phone) return { countryCode: '+1', localNumber: '' };
  const trimmed = phone.trim();
  if (trimmed.startsWith('+81')) {
    return {
      countryCode: '+81',
      localNumber: trimmed.replace(/^\+81[-\s]?/, '')
    };
  }
  return {
    countryCode: '+1',
    localNumber: trimmed.replace(/^\+1[-\s]?/, '')
  };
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
  const [tasks, setTasks] = useState([]);
  const [smsLogs, setSmsLogs] = useState([]);
  const [smsConfig, setSmsConfig] = useState({
    webhookUrl: '',
    autoCheckRemindersOnLoad: false,
    senderName: 'TeamSync'
  });

  // UI状態
  const [activeTab, setActiveTab] = useState('tasks'); // 'tasks' | 'members' | 'sms' | 'deploy'
  const [currentMemberId, setCurrentMemberId] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'incomplete' | 'completed' | 'mine' | 'urgent'
  const [expandedTaskIds, setExpandedTaskIds] = useState({});

  // モーダル状態
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [deleteConfirm, setDeleteConfirm] = useState(null); // { type: 'task' | 'member', id, label }

  // トースト通知（SMSプレビューや操作フィードバック）
  const [toasts, setToasts] = useState([]);
  const [isSendingSms, setIsSendingSms] = useState(false);
  const [copiedKey, setCopiedKey] = useState(null);

  // メンバー追加/編集フォーム状態
  const [memberForm, setMemberForm] = useState({ name: '', countryCode: '+1', phone: '' });
  const [editingMemberId, setEditingMemberId] = useState(null);
  const [memberFormError, setMemberFormError] = useState('');

  // タスク作成/編集フォーム状態
  const [taskForm, setTaskForm] = useState({
    title: '',
    description: '',
    link: '',
    dueDate: getOffsetDateString(3, DEFAULT_TIMEZONE),
    dueTimezone: DEFAULT_TIMEZONE,
    assigneeType: 'ALL', // 'ALL' | 'SPECIFIC'
    assigneeIds: []
  });
  const [taskFormError, setTaskFormError] = useState('');

  // SMS設定フォームの一時状態
  const [webhookInput, setWebhookInput] = useState('');
  const [senderNameInput, setSenderNameInput] = useState('TeamSync');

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
  // Firebase 認証（RULE 3 厳守）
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
  // Firestore リアルタイム購読（RULE 1, 2, 3 厳守）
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
        // 期限が近い順にソート（JSメモリ内でソート）
        list.sort((a, b) => (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99'));
        setTasks(list);
      },
      (err) => {
        console.error('Tasks snapshot error:', err);
        setSyncError('タスクデータの同期中にエラーが発生しました。');
      }
    );

    // 3. SMSログコレクション購読
    const logsCol = collection(db, 'artifacts', appId, 'public', 'data', 'sms_logs');
    const unsubLogs = onSnapshot(
      logsCol,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
        list.sort((a, b) => (b.sentAt || '').localeCompare(a.sentAt || ''));
        setSmsLogs(list);
      },
      (err) => {
        console.error('SMS logs snapshot error:', err);
      }
    );

    // 4. SMS設定ドキュメント購読
    const configDoc = doc(db, 'artifacts', appId, 'public', 'data', 'settings', 'sms_config');
    const unsubConfig = onSnapshot(
      configDoc,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setSmsConfig((prev) => ({ ...prev, ...data }));
          setWebhookInput(data.webhookUrl || '');
          setSenderNameInput(data.senderName || 'TeamSync');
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

  // 現在の操作メンバーが未選択でメンバーが存在する場合、先頭をデフォルト表示用に維持（任意選択も可）
  useEffect(() => {
    if (currentMemberId && !members.some((m) => m.id === currentMemberId)) {
      setCurrentMemberId('');
    }
  }, [members, currentMemberId]);

  // --------------------------------------------------------------------------
  // タスク担当者・完了状態の計算ヘルパー
  // --------------------------------------------------------------------------

  /**
   * タスクの対象メンバーオブジェクト配列を取得する（「全員」の場合は全登録メンバー）
   */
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

  /**
   * タスクの未完了メンバー一覧を取得する
   */
  const getIncompleteMembersForTask = useCallback(
    (task) => {
      const targets = getTargetMembersForTask(task);
      const completedBy = Array.isArray(task.completedBy) ? task.completedBy : [];
      return targets.filter((m) => !completedBy.includes(m.id));
    },
    [getTargetMembersForTask]
  );

  /**
   * タスク全体が完了しているかどうかを判定する
   */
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
  // SMS送信エンジン（実Webhook連携 + Firestoreログ記録 + 画面通知）
  // --------------------------------------------------------------------------
  const dispatchSmsNotification = useCallback(
    async ({ type, task, recipients, message }) => {
      if (!recipients || recipients.length === 0) return;

      const sentAt = new Date().toISOString();
      const webhookUrl = smsConfig.webhookUrl?.trim();
      let deliveryMode = 'simulation';
      let deliveryNote = 'アプリ内SMSシミュレーターで送信（Webhook未設定）';

      // Webhook URL が設定されている場合は実際にPOST送信を試みる
      if (webhookUrl) {
        try {
          const response = await fetch(webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              event: type,
              sender: smsConfig.senderName || 'TeamSync',
              taskId: task?.id || '',
              taskTitle: task?.title || '',
              dueDate: task?.dueDate || '',
              dueTimezone: task?.dueTimezone || DEFAULT_TIMEZONE,
              recipients: recipients.map((r) => ({
                id: r.id,
                name: r.name,
                phone: toE164Phone(r.phone),
                displayPhone: r.phone
              })),
              message,
              sentAt
            })
          });
          if (response.ok) {
            deliveryMode = 'webhook_sent';
            deliveryNote = 'Webhook経由でSMS送信リクエスト完了';
          } else {
            deliveryMode = 'webhook_error';
            deliveryNote = `Webhook応答エラー (HTTP ${response.status})`;
          }
        } catch (err) {
          console.error('Webhook POST failed:', err);
          deliveryMode = 'webhook_error';
          deliveryNote = 'Webhook接続エラー（CORSまたはURLをご確認ください）';
        }
      }

      // 各宛先ごとにSMSログを保存
      const logEntries = recipients.map((recipient) => ({
        type, // 'NEW_TASK' | 'REMINDER_3D' | 'REMINDER_1D'
        taskId: task?.id || '',
        taskTitle: task?.title || '',
        recipientId: recipient.id,
        recipientName: recipient.name,
        recipientPhone: recipient.phone,
        message,
        deliveryMode,
        deliveryNote,
        sentAt
      }));

      if (isFirebaseConfigured && db && user) {
        const logsCol = collection(db, 'artifacts', appId, 'public', 'data', 'sms_logs');
        await Promise.all(logEntries.map((entry) => addDoc(logsCol, entry)));
      } else {
        setSmsLogs((prev) => [
          ...logEntries.map((e, idx) => ({ ...e, id: `local-log-${Date.now()}-${idx}` })),
          ...prev
        ]);
      }

      // リアルタイムSMS通知トーストを表示
      const typeLabel =
        type === 'NEW_TASK'
          ? '新規タスク作成SMS通知'
          : type === 'REMINDER_3D'
          ? '期日3日前リマインドSMS'
          : '期日1日前リマインドSMS';

      pushToast({
        variant: 'sms',
        title: `${typeLabel}（${recipients.length}名宛）`,
        subtitle: recipients.map((r) => `${r.name} (${r.phone})`).join('、'),
        body: message
      });
    },
    [smsConfig, user, pushToast]
  );

  // --------------------------------------------------------------------------
  // 期日3日前・1日前の未完了者リマインダー抽出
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
   * リマインダーSMSを一括送信（未送信分のみ、または強制再送）
   */
  const runReminderCheck = async (includeAlreadySent = false) => {
    const targets = pendingReminders.filter((item) =>
      includeAlreadySent ? true : !item.alreadySent
    );

    if (targets.length === 0) {
      pushToast({
        variant: 'info',
        title: '送信対象のリマインダーはありません',
        body: '現在、期日3日前または1日前で未完了・未送信のタスクはありません。'
      });
      return;
    }

    setIsSendingSms(true);
    try {
      for (const item of targets) {
        const { task, daysLeft, reminderType, incompleteMembers } = item;
        const tzInfo = TIMEZONES[task.dueTimezone] || TIMEZONES[DEFAULT_TIMEZONE];
        const prefix = daysLeft === 3 ? '【期限3日前リマインド】' : '【明日が期限です！】';
        const linkPart = task.link ? `\nリンク: ${normalizeUrl(task.link)}` : '';
        const message = `${prefix}\nタスク「${task.title}」が未完了です。\n期限: ${task.dueDate} (${tzInfo.shortLabel})${linkPart}`;

        await dispatchSmsNotification({
          type: reminderType,
          task,
          recipients: incompleteMembers,
          message
        });

        // 重複送信防止フラグを更新
        const updatePayload =
          daysLeft === 3
            ? { reminded3Days: true, reminded3DaysAt: new Date().toISOString() }
            : { reminded1Day: true, reminded1DayAt: new Date().toISOString() };

        if (isFirebaseConfigured && db && user) {
          await updateDoc(
            doc(db, 'artifacts', appId, 'public', 'data', 'tasks', task.id),
            updatePayload
          );
        } else {
          setTasks((prev) =>
            prev.map((t) => (t.id === task.id ? { ...t, ...updatePayload } : t))
          );
        }
      }
    } catch (err) {
      console.error('Reminder dispatch error:', err);
      pushToast({
        variant: 'error',
        title: 'リマインダー送信エラー',
        body: '処理中にエラーが発生しました。'
      });
    } finally {
      setIsSendingSms(false);
    }
  };

  // --------------------------------------------------------------------------
  // メンバー CRUD 操作
  // --------------------------------------------------------------------------
  const handleSaveMember = async (e) => {
    e.preventDefault();
    setMemberFormError('');

    const trimmedName = memberForm.name.trim();
    const trimmedPhone = memberForm.phone.trim();
    const selectedCountryCode = memberForm.countryCode || '+1';

    if (!trimmedName) {
      setMemberFormError('メンバーの名前を入力してください。');
      return;
    }
    if (!trimmedPhone) {
      setMemberFormError('SMS送信用に電話番号を入力してください。');
      return;
    }

    // 選択された国番号（+1 / +81）に応じたバリデーション＆自動正規化
    const parsedPhone = normalizePhoneNumber(trimmedPhone, selectedCountryCode);
    if (!parsedPhone.valid) {
      setMemberFormError(
        selectedCountryCode === '+1'
          ? '有効なアメリカの電話番号（+1・市外局番含む10桁）を入力してください（例: 555-123-4567）。'
          : '有効な日本の電話番号（+81・携帯または固定電話）を入力してください（例: 090-1234-5678 または 90-1234-5678）。'
      );
      return;
    }

    const formattedPhone = parsedPhone.formatted;

    try {
      if (editingMemberId) {
        const payload = { name: trimmedName, phone: formattedPhone };
        if (isFirebaseConfigured && db && user) {
          await updateDoc(
            doc(db, 'artifacts', appId, 'public', 'data', 'members', editingMemberId),
            payload
          );
        } else {
          setMembers((prev) =>
            prev.map((m) => (m.id === editingMemberId ? { ...m, ...payload } : m))
          );
        }
        pushToast({
          variant: 'success',
          title: 'メンバー情報を更新しました',
          body: `${trimmedName}（${formattedPhone}）`
        });
        setEditingMemberId(null);
      } else {
        const color = AVATAR_COLORS[members.length % AVATAR_COLORS.length];
        const newMember = {
          name: trimmedName,
          phone: formattedPhone,
          color,
          createdAt: new Date().toISOString()
        };
        if (isFirebaseConfigured && db && user) {
          const docRef = await addDoc(
            collection(db, 'artifacts', appId, 'public', 'data', 'members'),
            newMember
          );
          if (!currentMemberId) setCurrentMemberId(docRef.id);
        } else {
          const id = `local-member-${Date.now()}`;
          setMembers((prev) => [...prev, { id, ...newMember }]);
          if (!currentMemberId) setCurrentMemberId(id);
        }
        pushToast({
          variant: 'success',
          title: '新しいメンバーを登録しました',
          body: `${trimmedName}さんを追加しました。SMS通知の対象になります。`
        });
      }
      setMemberForm({ name: '', countryCode: selectedCountryCode, phone: '' });
    } catch (err) {
      console.error('Save member error:', err);
      setMemberFormError('保存に失敗しました。通信状況を確認してください。');
    }
  };

  const handleDeleteMember = async (memberId) => {
    try {
      if (isFirebaseConfigured && db && user) {
        await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'members', memberId));
      } else {
        setMembers((prev) => prev.filter((m) => m.id !== memberId));
      }
      if (currentMemberId === memberId) setCurrentMemberId('');
      pushToast({
        variant: 'info',
        title: 'メンバーを削除しました',
        body: 'グループメンバーリストから削除されました。'
      });
    } catch (err) {
      console.error('Delete member error:', err);
    }
  };

  // --------------------------------------------------------------------------
  // タスク CRUD 操作 & 作成時SMS通知（要望④⑤⑥⑦）
  // --------------------------------------------------------------------------
  const openCreateTaskModal = () => {
    setEditingTask(null);
    setTaskForm({
      title: '',
      description: '',
      link: '',
      dueDate: getOffsetDateString(3, DEFAULT_TIMEZONE),
      dueTimezone: DEFAULT_TIMEZONE,
      assigneeType: 'ALL',
      assigneeIds: []
    });
    setTaskFormError('');
    setIsTaskModalOpen(true);
  };

  const openEditTaskModal = (task) => {
    setEditingTask(task);
    const tz = TIMEZONES[task.dueTimezone] ? task.dueTimezone : DEFAULT_TIMEZONE;
    setTaskForm({
      title: task.title || '',
      description: task.description || '',
      link: task.link || '',
      dueDate: task.dueDate || getTodayDateString(tz),
      dueTimezone: tz,
      assigneeType: task.assigneeType || 'ALL',
      assigneeIds: Array.isArray(task.assigneeIds) ? task.assigneeIds : []
    });
    setTaskFormError('');
    setIsTaskModalOpen(true);
  };

  const toggleFormAssignee = (memberId) => {
    setTaskForm((prev) => {
      const exists = prev.assigneeIds.includes(memberId);
      const nextIds = exists
        ? prev.assigneeIds.filter((id) => id !== memberId)
        : [...prev.assigneeIds, memberId];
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

    const title = taskForm.title.trim();
    if (!title) {
      setTaskFormError('タスクのタイトルを入力してください。');
      return;
    }
    if (!taskForm.dueDate) {
      setTaskFormError('期限を設定してください。');
      return;
    }
    if (taskForm.assigneeType === 'SPECIFIC' && taskForm.assigneeIds.length === 0) {
      setTaskFormError('該当者を1名以上選択するか、「全員」を選択してください。');
      return;
    }

    const creator = members.find((m) => m.id === currentMemberId);
    const createdByName = creator ? creator.name : 'グループメンバー';
    const selectedTimezone = TIMEZONES[taskForm.dueTimezone]
      ? taskForm.dueTimezone
      : DEFAULT_TIMEZONE;

    try {
      if (editingTask) {
        // 既存タスク編集（期限またはタイムゾーンが変更されたらリマインドフラグをリセット）
        const dueDateChanged =
          editingTask.dueDate !== taskForm.dueDate ||
          (editingTask.dueTimezone || DEFAULT_TIMEZONE) !== selectedTimezone;
        const updatePayload = {
          title,
          description: taskForm.description.trim(),
          link: taskForm.link.trim(),
          dueDate: taskForm.dueDate,
          dueTimezone: selectedTimezone,
          assigneeType: taskForm.assigneeType,
          assigneeIds: taskForm.assigneeType === 'ALL' ? [] : taskForm.assigneeIds,
          updatedAt: new Date().toISOString(),
          ...(dueDateChanged ? { reminded3Days: false, reminded1Day: false } : {})
        };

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

        pushToast({
          variant: 'success',
          title: 'タスクを更新しました',
          body: `「${title}」の変更を保存しました。`
        });
      } else {
        // 新規タスク作成（要望⑦：作成時に該当者へSMS通知を自動送信）
        const newTaskData = {
          title,
          description: taskForm.description.trim(),
          link: taskForm.link.trim(),
          dueDate: taskForm.dueDate,
          dueTimezone: selectedTimezone,
          assigneeType: taskForm.assigneeType,
          assigneeIds: taskForm.assigneeType === 'ALL' ? [] : taskForm.assigneeIds,
          completedBy: [],
          manualCompleted: false,
          createdBy: createdByName,
          createdAt: new Date().toISOString(),
          reminded3Days: false,
          reminded1Day: false
        };

        let createdTaskId = '';
        if (isFirebaseConfigured && db && user) {
          const docRef = await addDoc(
            collection(db, 'artifacts', appId, 'public', 'data', 'tasks'),
            newTaskData
          );
          createdTaskId = docRef.id;
        } else {
          createdTaskId = `local-task-${Date.now()}`;
          setTasks((prev) => [{ id: createdTaskId, ...newTaskData }, ...prev]);
        }

        // SMS送信先を決定（「全員」なら登録メンバー全員、個別指定なら対象者）
        const recipients =
          newTaskData.assigneeType === 'ALL'
            ? members
            : members.filter((m) => newTaskData.assigneeIds.includes(m.id));

        const assigneeLabel =
          newTaskData.assigneeType === 'ALL'
            ? '全員'
            : recipients.map((r) => r.name).join('・');

        const linkLine = newTaskData.link ? `\nリンク: ${normalizeUrl(newTaskData.link)}` : '';
        const detailLine = newTaskData.description
          ? `\n詳細: ${newTaskData.description.slice(0, 60)}${newTaskData.description.length > 60 ? '…' : ''}`
          : '';
        const tzInfo = TIMEZONES[selectedTimezone] || TIMEZONES[DEFAULT_TIMEZONE];

        const smsMessage = `【新規タスク作成】\n「${title}」が追加されました。\n担当: ${assigneeLabel}\n期限: ${newTaskData.dueDate} (${tzInfo.shortLabel})${detailLine}${linkLine}`;

        if (recipients.length > 0) {
          await dispatchSmsNotification({
            type: 'NEW_TASK',
            task: { id: createdTaskId, ...newTaskData },
            recipients,
            message: smsMessage
          });
        } else {
          pushToast({
            variant: 'success',
            title: 'タスクを追加しました',
            body: 'メンバーを登録すると、作成時にSMS通知が自動送信されます。'
          });
        }
      }

      setIsTaskModalOpen(false);
    } catch (err) {
      console.error('Save task error:', err);
      setTaskFormError('タスクの保存に失敗しました。もう一度お試しください。');
    }
  };

  /**
   * 特定メンバーの完了ステータスを切り替える
   */
  const toggleMemberTaskCompletion = async (task, memberId) => {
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
   * タスク全体の完了状態を一括切り替えする
   */
  const toggleEntireTaskCompletion = async (task) => {
    const targets = getTargetMembersForTask(task);
    const fullyDone = isTaskFullyCompleted(task);

    const payload =
      targets.length === 0
        ? { manualCompleted: !fullyDone }
        : { completedBy: fullyDone ? [] : targets.map((m) => m.id) };

    try {
      if (isFirebaseConfigured && db && user) {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'tasks', task.id), payload);
      } else {
        setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, ...payload } : t)));
      }
    } catch (err) {
      console.error('Toggle full task error:', err);
    }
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
  // SMS Webhook 設定保存
  // --------------------------------------------------------------------------
  const handleSaveSmsConfig = async (e) => {
    e.preventDefault();
    const payload = {
      webhookUrl: webhookInput.trim(),
      senderName: senderNameInput.trim() || 'TeamSync',
      updatedAt: new Date().toISOString()
    };
    try {
      if (isFirebaseConfigured && db && user) {
        await setDoc(
          doc(db, 'artifacts', appId, 'public', 'data', 'settings', 'sms_config'),
          payload,
          { merge: true }
        );
      } else {
        setSmsConfig((prev) => ({ ...prev, ...payload }));
      }
      pushToast({
        variant: 'success',
        title: 'SMS連携設定を保存しました',
        body: payload.webhookUrl
          ? 'タスク作成・リマインド時にWebhookへ送信されます。'
          : 'Webhookが空のためシミュレーションモードで動作します。'
      });
    } catch (err) {
      console.error('Save config error:', err);
    }
  };

  // --------------------------------------------------------------------------
  // サンプルデータ投入（初回オンボーディング用）
  // --------------------------------------------------------------------------
  const loadDemoData = async () => {
    const demoMembers = [
      { name: '佐藤 健太', phone: '+1-480-555-0142', color: AVATAR_COLORS[0], createdAt: new Date().toISOString() },
      { name: '鈴木 美咲', phone: '+1-480-555-0188', color: AVATAR_COLORS[1], createdAt: new Date().toISOString() },
      { name: '高橋 翔太', phone: '+81-90-1234-5678', color: AVATAR_COLORS[2], createdAt: new Date().toISOString() }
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
          dueDate: getOffsetDateString(1, 'America/Phoenix'), // 1日前リマインド対象（メサ時間）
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
          description: 'トップページとモバイル画面のUIデザインを確認し、修正点をコメントしてください。',
          link: 'https://github.com',
          dueDate: getOffsetDateString(3, 'Asia/Tokyo'), // 3日前リマインド対象（日本時間）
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
      total: tasks.length,
      completed,
      incomplete,
      urgent
    };
  }, [tasks, isTaskFullyCompleted]);

  const filteredTasks = useMemo(() => {
    return tasks.filter((task) => {
      const done = isTaskFullyCompleted(task);
      const days = getDaysUntilDue(task.dueDate, task.dueTimezone || DEFAULT_TIMEZONE);

      if (statusFilter === 'incomplete' && done) return false;
      if (statusFilter === 'completed' && !done) return false;
      if (statusFilter === 'urgent' && (done || days === null || days > 3)) return false;
      if (statusFilter === 'mine' && currentMemberId) {
        const isAssigned =
          task.assigneeType === 'ALL' ||
          (Array.isArray(task.assigneeIds) && task.assigneeIds.includes(currentMemberId));
        if (!isAssigned) return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchTitle = (task.title || '').toLowerCase().includes(q);
        const matchDesc = (task.description || '').toLowerCase().includes(q);
        const targetNames = getTargetMembersForTask(task)
          .map((m) => m.name.toLowerCase())
          .join(' ');
        const matchAssignee =
          targetNames.includes(q) || (task.assigneeType === 'ALL' && '全員'.includes(q));
        if (!matchTitle && !matchDesc && !matchAssignee) return false;
      }

      return true;
    });
  }, [tasks, statusFilter, searchQuery, currentMemberId, isTaskFullyCompleted, getTargetMembersForTask]);

  // クリップボードコピーヘルパー（iframe対応フォールバック付き）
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

  // GitHub Actions 自動リマインダー用ワークフローYAMLテンプレート
  const githubActionsYaml = `name: Daily SMS Task Reminder

on:
  schedule:
    # アリゾナ州メサ時間 朝9:00 (MST UTC-7 = UTC 16:00) に実行
    - cron: '0 16 * * *'
    # 日本時間 朝9:00 (JST UTC+9 = UTC 0:00) に実行
    - cron: '0 0 * * *'
  workflow_dispatch: # GitHub画面から手動実行も可能

jobs:
  send-sms-reminders:
    runs-on: ubuntu-latest
    steps:
      - name: Check tasks & send SMS via Twilio
        env:
          TWILIO_ACCOUNT_SID: \${{ secrets.TWILIO_ACCOUNT_SID }}
          TWILIO_AUTH_TOKEN: \${{ secrets.TWILIO_AUTH_TOKEN }}
          TWILIO_PHONE_NUMBER: \${{ secrets.TWILIO_PHONE_NUMBER }}
          FIREBASE_PROJECT_ID: \${{ secrets.FIREBASE_PROJECT_ID }}
          FIREBASE_SERVICE_ACCOUNT: \${{ secrets.FIREBASE_SERVICE_ACCOUNT }}
        run: |
          npm install firebase-admin twilio
          node scripts/check-reminders.js`;

  const reminderScriptJs = `// scripts/check-reminders.js (GitHub Actionsから毎日実行)
const admin = require('firebase-admin');
const twilio = require('twilio');

admin.initializeApp({
  credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT))
});
const db = admin.firestore();
const smsClient = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);

// 指定タイムゾーンでの「今日 (YYYY-MM-DD)」を取得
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

// +1 (アメリカ) / +81 (日本) の電話番号を E.164 形式に変換
function toE164(phone) {
  const trimmed = (phone || '').trim();
  const digits = trimmed.replace(/\\D/g, '');
  if (trimmed.startsWith('+81') || digits.startsWith('81')) {
    let national = digits.startsWith('81') ? digits.slice(2) : digits;
    if (national.startsWith('0')) national = national.slice(1);
    return \`+81\${national}\`;
  }
  const usDigits = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
  return \`+1\${usDigits}\`;
}

async function main() {
  const appId = '${appId}';
  const membersSnap = await db.collection(\`artifacts/\${appId}/public/data/members\`).get();
  const members = membersSnap.docs.map(d => ({ id: d.id, ...d.data() }));

  const tasksSnap = await db.collection(\`artifacts/\${appId}/public/data/tasks\`).get();

  for (const docSnap of tasksSnap.docs) {
    const task = docSnap.data();
    const [y, m, d] = (task.dueDate || '').split('-').map(Number);
    if (!y) continue;

    // タスクに設定されたタイムゾーン（America/Phoenix または Asia/Tokyo）基準で残り日数を判定
    const tz = task.dueTimezone || 'America/Phoenix';
    const tzLabel = tz === 'Asia/Tokyo' ? '日本時間 JST' : 'メサ時間 MST';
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

    for (const member of incomplete) {
      await smsClient.messages.create({
        body: \`【期限\${diffDays}日前】タスク「\${task.title}」が未完了です（期限: \${task.dueDate} \${tzLabel}）\`,
        from: process.env.TWILIO_PHONE_NUMBER,
        to: toE164(member.phone)
      });
    }

    await docSnap.ref.update(diffDays === 3 ? { reminded3Days: true } : { reminded1Day: true });
  }
}
main().catch(console.error);`;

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

  // 未送信リマインダー件数（バッジ表示用）
  const unsentReminderCount = pendingReminders.filter((r) => !r.alreadySent).length;

  // ==========================================================================
  // レンダリング
  // ==========================================================================
  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 font-sans selection:bg-indigo-100 selection:text-indigo-900 pb-20 md:pb-10">
      {/* ====================================================================
          トースト通知エリア（SMS通知のスマホ受信風プレビュー含む）
      ==================================================================== */}
      <div className="fixed top-4 right-4 z-50 flex flex-col gap-2.5 w-[calc(100vw-2rem)] max-w-sm pointer-events-none">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto rounded-2xl shadow-xl border p-4 transition-all duration-300 backdrop-blur-md ${
              toast.variant === 'sms'
                ? 'bg-slate-900/95 text-white border-indigo-500/40'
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
                  toast.variant === 'sms'
                    ? 'bg-indigo-500 text-white'
                    : toast.variant === 'error'
                    ? 'bg-rose-100 text-rose-600'
                    : toast.variant === 'success'
                    ? 'bg-emerald-100 text-emerald-600'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {toast.variant === 'sms' ? (
                  <Smartphone className="w-4 h-4" />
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
                  <p className="text-xs text-indigo-300 mt-0.5 truncate">宛先: {toast.subtitle}</p>
                )}
                {toast.body && (
                  <p
                    className={`text-xs mt-1.5 whitespace-pre-line leading-relaxed ${
                      toast.variant === 'sms' ? 'text-slate-200 bg-slate-800/80 p-2 rounded-lg' : 'text-slate-600'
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
          {/* ブランドロゴ */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center text-white shadow-md shadow-indigo-200 shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 truncate">
                TeamSync Task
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
              </div>
            </div>
          </div>

          {/* デスクトップタブ */}
          <nav className="hidden md:flex items-center bg-slate-100/90 p-1 rounded-xl border border-slate-200/60">
            {[
              { id: 'tasks', label: 'タスク', icon: CheckCircle2 },
              { id: 'members', label: 'メンバー', icon: Users, badge: members.length },
              {
                id: 'sms',
                label: 'SMS・リマインド',
                icon: MessageSquare,
                badge: unsentReminderCount > 0 ? unsentReminderCount : null,
                badgeUrgent: unsentReminderCount > 0
              },
              { id: 'deploy', label: 'GitHub・連携', icon: GitBranch }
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
                {/* 初期空状態オンボーディングバナー */}
                {members.length === 0 && tasks.length === 0 && (
                  <div className="bg-gradient-to-br from-indigo-600 via-indigo-600 to-violet-700 rounded-3xl p-6 sm:p-8 text-white shadow-xl shadow-indigo-200/70">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                      <div className="space-y-2 max-w-xl">
                        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 text-xs font-semibold backdrop-blur-sm">
                          <Sparkles className="w-3.5 h-3.5" />
                          グループタスク管理をはじめましょう
                        </div>
                        <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight">
                          まずはメンバーを登録して、タスクを共有しましょう
                        </h2>
                        <p className="text-indigo-100 text-sm leading-relaxed">
                          メンバーの名前と電話番号を登録すると、タスク作成時のSMS通知や、期限3日前・1日前の未完了者への自動リマインドが利用できます。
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
                          className="px-5 py-3 rounded-xl bg-indigo-500/40 hover:bg-indigo-500/60 text-white border border-white/25 font-semibold text-sm transition-all flex items-center gap-2"
                        >
                          <Sparkles className="w-4 h-4" />
                          サンプルデータで試す
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* リマインダー対象タスクがある場合のクイック通知バー */}
                {unsentReminderCount > 0 && (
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
                          完了していない担当メンバーの電話番号宛にSMSリマインダーを送信できます。
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={() => runReminderCheck(false)}
                      disabled={isSendingSms}
                      className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs sm:text-sm font-bold transition-all shadow-sm flex items-center justify-center gap-2 shrink-0 disabled:opacity-60"
                    >
                      <Send className="w-4 h-4" />
                      今すぐSMSリマインド送信
                    </button>
                  </div>
                )}

                {/* 統計サマリーカード */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                  <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm">
                    <p className="text-xs font-semibold text-slate-500">総タスク</p>
                    <p className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-1">
                      {stats.total}
                    </p>
                  </div>
                  <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm">
                    <p className="text-xs font-semibold text-indigo-600">進行中（未完了）</p>
                    <p className="text-2xl sm:text-3xl font-extrabold text-indigo-700 mt-1">
                      {stats.incomplete}
                    </p>
                  </div>
                  <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm">
                    <p className="text-xs font-semibold text-amber-600">期限3日以内・超過</p>
                    <p className="text-2xl sm:text-3xl font-extrabold text-amber-600 mt-1">
                      {stats.urgent}
                    </p>
                  </div>
                  <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm">
                    <p className="text-xs font-semibold text-emerald-600">完了済み</p>
                    <p className="text-2xl sm:text-3xl font-extrabold text-emerald-600 mt-1">
                      {stats.completed}
                    </p>
                  </div>
                </div>

                {/* コントロールバー（検索・フィルター・新規追加ボタン） */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
                    {/* 検索 */}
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

                    {/* フィルターピル */}
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
                      {[
                        { id: 'all', label: 'すべて' },
                        { id: 'incomplete', label: '未完了' },
                        { id: 'urgent', label: '期限間近' },
                        ...(currentMemberId ? [{ id: 'mine', label: '自分の担当' }] : []),
                        { id: 'completed', label: '完了' }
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

                  {/* 新規タスク追加ボタン */}
                  <button
                    onClick={openCreateTaskModal}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white font-bold text-sm shadow-md shadow-indigo-200 transition-all flex items-center justify-center gap-2 shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    新しいタスクを追加
                  </button>
                </div>

                {/* タスクカードリスト */}
                {filteredTasks.length === 0 ? (
                  <div className="bg-white rounded-3xl border border-dashed border-slate-300 p-12 text-center">
                    <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
                      <CheckCircle2 className="w-6 h-6" />
                    </div>
                    <p className="text-base font-bold text-slate-700">表示できるタスクがありません</p>
                    <p className="text-sm text-slate-500 mt-1">
                      「新しいタスクを追加」ボタンからタスクを作成しましょう。
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    {filteredTasks.map((task) => {
                      const targets = getTargetMembersForTask(task);
                      const completedBy = Array.isArray(task.completedBy) ? task.completedBy : [];
                      const completedCount = targets.filter((m) =>
                        completedBy.includes(m.id)
                      ).length;
                      const fullyDone = isTaskFullyCompleted(task);
                      const isExpanded = Boolean(expandedTaskIds[task.id]);
                      const progressPercent =
                        targets.length > 0 ? Math.round((completedCount / targets.length) * 100) : fullyDone ? 100 : 0;

                      const isCurrentMemberAssigned =
                        currentMemberId && targets.some((m) => m.id === currentMemberId);
                      const isCurrentMemberDone =
                        currentMemberId && completedBy.includes(currentMemberId);

                      return (
                        <div
                          key={task.id}
                          className={`bg-white rounded-2xl border transition-all duration-200 ${
                            fullyDone
                              ? 'border-slate-200/80 bg-slate-50/50 opacity-85'
                              : 'border-slate-200/90 shadow-sm hover:shadow-md hover:border-indigo-200'
                          }`}
                        >
                          <div className="p-4 sm:p-5">
                            {/* 上部行：完了チェック + タイトル + アクション */}
                            <div className="flex items-start gap-3.5">
                              {/* タスク全体の完了トグルボタン */}
                              <button
                                onClick={() => toggleEntireTaskCompletion(task)}
                                title={fullyDone ? '未完了に戻す' : '全員分を完了にする'}
                                className={`mt-0.5 shrink-0 transition-transform active:scale-90 ${
                                  fullyDone
                                    ? 'text-emerald-500'
                                    : 'text-slate-300 hover:text-indigo-500'
                                }`}
                              >
                                {fullyDone ? (
                                  <CheckCircle2 className="w-6 h-6" />
                                ) : (
                                  <Circle className="w-6 h-6" />
                                )}
                              </button>

                              {/* メイン情報 */}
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
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-violet-50 text-violet-700 border border-violet-200">
                                      <MessageSquare className="w-3 h-3" />
                                      {task.reminded1Day
                                        ? '1日前SMS済'
                                        : '3日前SMS済'}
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

                                {/* 外部リンク */}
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

                              {/* 編集・削除ボタン */}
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

                            {/* 下部：担当者ごとの個別完了チェックエリア */}
                            {targets.length > 0 && (
                              <div className="mt-4 pt-3.5 border-t border-slate-100">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                  {/* メンバーごとの完了チップ（クリックで各自の完了を切り替え可能） */}
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-xs font-semibold text-slate-500 mr-1">
                                      担当進捗 ({completedCount}/{targets.length}):
                                    </span>
                                    {targets.map((member) => {
                                      const isDone = completedBy.includes(member.id);
                                      return (
                                        <button
                                          key={member.id}
                                          onClick={() =>
                                            toggleMemberTaskCompletion(task, member.id)
                                          }
                                          title={`${member.name}の完了ステータスを切り替え`}
                                          className={`inline-flex items-center gap-1.5 pl-1.5 pr-2.5 py-1 rounded-full text-xs font-semibold border transition-all ${
                                            isDone
                                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                              : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40'
                                          }`}
                                        >
                                          <span
                                            className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold text-white ${
                                              isDone ? 'bg-emerald-500' : member.color || 'bg-indigo-500'
                                            }`}
                                          >
                                            {isDone ? <Check className="w-3 h-3" /> : member.name.slice(0, 1)}
                                          </span>
                                          <span>{member.name}</span>
                                        </button>
                                      );
                                    })}
                                  </div>

                                  {/* 現在選択中の操作メンバー用のワンタップ完了ボタン */}
                                  <div className="flex items-center gap-2 ml-auto">
                                    {isCurrentMemberAssigned && (
                                      <button
                                        onClick={() =>
                                          toggleMemberTaskCompletion(task, currentMemberId)
                                        }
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

                                {/* 進捗バー */}
                                <div className="mt-2.5 w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                  <div
                                    className={`h-full rounded-full transition-all duration-300 ${
                                      progressPercent === 100 ? 'bg-emerald-500' : 'bg-indigo-500'
                                    }`}
                                    style={{ width: `${progressPercent}%` }}
                                  />
                                </div>

                                {/* 折りたたみ詳細（作成者やリマインド予定） */}
                                {isExpanded && (
                                  <div className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-500 flex flex-wrap gap-x-6 gap-y-1.5">
                                    <span>作成者: {task.createdBy || 'メンバー'}</span>
                                    <span>作成日時: {formatDateTime(task.createdAt)}</span>
                                    <span>
                                      未完了リマインド対象:{' '}
                                      {getIncompleteMembersForTask(task).length > 0
                                        ? getIncompleteMembersForTask(task)
                                            .map((m) => `${m.name}(${m.phone})`)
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
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ==============================================================
                TAB 2: メンバー管理（名前・電話番号登録）
            ============================================================== */}
            {activeTab === 'members' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* メンバー登録フォーム */}
                <div className="lg:col-span-5">
                  <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-5 sm:p-6 sticky top-24">
                    <div className="flex items-center gap-2.5 mb-4">
                      <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
                        <Users className="w-5 h-5" />
                      </div>
                      <div>
                        <h2 className="text-base font-extrabold text-slate-900">
                          {editingMemberId ? 'メンバー情報を編集' : '新しいメンバーを登録'}
                        </h2>
                        <p className="text-xs text-slate-500">
                          SMS通知とリマインダー送信に使用されます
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
                          電話番号（SMS受信用 / 国番号選択） <span className="text-rose-500">*</span>
                        </label>
                        <div className="flex items-stretch rounded-xl border border-slate-200 focus-within:ring-2 focus-within:ring-indigo-500 overflow-hidden bg-white">
                          <select
                            aria-label="国番号を選択"
                            value={memberForm.countryCode}
                            onChange={(e) =>
                              setMemberForm((prev) => ({
                                ...prev,
                                countryCode: e.target.value
                              }))
                            }
                            className="bg-slate-100 hover:bg-slate-200/70 text-slate-800 text-xs font-bold px-2.5 py-2.5 border-r border-slate-200 focus:outline-none cursor-pointer shrink-0"
                          >
                            {COUNTRY_CODES.map((c) => (
                              <option key={c.code} value={c.code}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                          <input
                            type="tel"
                            value={memberForm.phone}
                            onChange={(e) =>
                              setMemberForm((prev) => ({ ...prev, phone: e.target.value }))
                            }
                            placeholder={
                              memberForm.countryCode === '+81'
                                ? '例：090-1234-5678'
                                : '例：555-123-4567'
                            }
                            className="w-full px-3 py-2.5 text-sm focus:outline-none"
                          />
                        </div>
                        <p className="text-[11px] text-slate-400 mt-1">
                          {memberForm.countryCode === '+81'
                            ? '日本の番号（例: 090-1234-5678）を入力すると、自動的に国際形式（+81-90-1234-5678）で保存されます。'
                            : 'アメリカの市外局番含む10桁（例: 555-123-4567）を入力すると、自動的に +1-XXX-XXX-XXXX 形式で保存されます。'}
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
                          className="flex-1 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm shadow-sm transition-all flex items-center justify-center gap-2"
                        >
                          {editingMemberId ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                          {editingMemberId ? '変更を保存' : 'メンバーを登録'}
                        </button>
                        {editingMemberId && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMemberId(null);
                              setMemberForm({ name: '', countryCode: '+1', phone: '' });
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
                        左のフォームから名前と電話番号を登録してください。
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      {members.map((member) => {
                        // このメンバーの未完了タスク数を集計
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
                                  <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                                    <Phone className="w-3 h-3" />
                                    {member.phone}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-1">
                                <button
                                  onClick={() => {
                                    const split = splitPhoneForForm(member.phone);
                                    setEditingMemberId(member.id);
                                    setMemberForm({
                                      name: member.name,
                                      countryCode: split.countryCode,
                                      phone: split.localNumber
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
                TAB 3: SMS通知・リマインダーセンター
            ============================================================== */}
            {activeTab === 'sms' && (
              <div className="space-y-6">
                {/* 本日のリマインダー対象チェックパネル */}
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-5 sm:p-6">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-100">
                    <div>
                      <div className="flex items-center gap-2">
                        <Bell className="w-5 h-5 text-indigo-600" />
                        <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                          期日3日前・1日前 SMSリマインダーチェック
                        </h2>
                      </div>
                      <p className="text-xs sm:text-sm text-slate-500 mt-1">
                        各タスクの基準タイムゾーン（🇺🇸 メサ: {getTodayDateString('America/Phoenix')} / 🇯🇵 日本: {getTodayDateString('Asia/Tokyo')}）で期日が3日後・1日後の未完了者を自動抽出しています。
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      <button
                        onClick={() => runReminderCheck(false)}
                        disabled={isSendingSms || unsentReminderCount === 0}
                        className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-400 text-white font-bold text-xs sm:text-sm shadow-sm transition-all flex items-center gap-2"
                      >
                        <Send className="w-4 h-4" />
                        未送信分をSMS送信 ({unsentReminderCount}件)
                      </button>
                      {pendingReminders.length > 0 && unsentReminderCount === 0 && (
                        <button
                          onClick={() => runReminderCheck(true)}
                          disabled={isSendingSms}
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
                                未完了の送信先:{' '}
                                <span className="font-semibold text-slate-800">
                                  {item.incompleteMembers
                                    .map((m) => `${m.name} (${m.phone})`)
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

                {/* SMS送信履歴ログ */}
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-5 sm:p-6">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2">
                      <MessageSquare className="w-5 h-5 text-indigo-600" />
                      <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                        SMS送信履歴（{smsLogs.length}件）
                      </h2>
                    </div>
                    <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-slate-100 text-slate-600">
                      {smsConfig.webhookUrl ? 'Webhook実送信モード' : 'アプリ内シミュレーションモード'}
                    </span>
                  </div>

                  {smsLogs.length === 0 ? (
                    <div className="py-10 text-center text-slate-400">
                      <Smartphone className="w-9 h-9 mx-auto mb-2 opacity-50" />
                      <p className="text-sm font-semibold text-slate-600">まだSMS送信履歴がありません</p>
                      <p className="text-xs mt-1">
                        新しいタスクを作成するか、リマインダーを送信するとここに記録されます。
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3 max-h-[500px] overflow-y-auto pr-1">
                      {smsLogs.map((log) => (
                        <div
                          key={log.id}
                          className="p-4 rounded-xl border border-slate-200/80 bg-slate-50/70 hover:bg-white transition-colors"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                                  log.type === 'NEW_TASK'
                                    ? 'bg-indigo-100 text-indigo-700'
                                    : log.type === 'REMINDER_1D'
                                    ? 'bg-rose-100 text-rose-700'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {log.type === 'NEW_TASK'
                                  ? '新規タスク通知'
                                  : log.type === 'REMINDER_1D'
                                  ? '1日前リマインド'
                                  : '3日前リマインド'}
                              </span>
                              <span className="text-sm font-bold text-slate-800">
                                {log.recipientName}
                              </span>
                              <span className="text-xs text-slate-500 flex items-center gap-1">
                                <Phone className="w-3 h-3" />
                                {log.recipientPhone}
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
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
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
                TAB 4: GitHub複数端末運用・実際のSMS自動送信連携設定
            ============================================================== */}
            {activeTab === 'deploy' && (
              <div className="space-y-6">
                {/* SMS Webhook 連携設定 */}
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-5 sm:p-6">
                  <div className="flex items-center gap-2.5 mb-4">
                    <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
                      <Settings className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                        実SMS送信 Webhook 連携設定
                      </h2>
                      <p className="text-xs text-slate-500">
                        Twilio Functions / Make / Zapier / GAS などのWebhook URLを登録すると、タスク作成時に実際のSMSを送信します。
                      </p>
                    </div>
                  </div>

                  <form onSubmit={handleSaveSmsConfig} className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="md:col-span-2">
                        <label className="block text-xs font-bold text-slate-700 mb-1.5">
                          SMS送信 Webhook URL（任意）
                        </label>
                        <input
                          type="url"
                          value={webhookInput}
                          onChange={(e) => setWebhookInput(e.target.value)}
                          placeholder="https://your-twilio-function.twil.io/send-sms"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1.5">
                          送信者ラベル
                        </label>
                        <input
                          type="text"
                          value={senderNameInput}
                          onChange={(e) => setSenderNameInput(e.target.value)}
                          placeholder="TeamSync"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm shadow-sm transition-all flex items-center gap-2"
                    >
                      <Check className="w-4 h-4" />
                      連携設定を保存
                    </button>
                  </form>
                </div>

                {/* GitHubを通じた複数端末運用ガイド */}
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-5 sm:p-6 space-y-5">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-xl bg-slate-900 text-white">
                      <GitBranch className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                        GitHubで複数端末共有 & 毎日自動リマインドする方法
                      </h2>
                      <p className="text-xs text-slate-500">
                        GitHub Pagesでメンバー全員のスマホ・PCからアクセス可能にし、GitHub Actionsで毎朝自動でSMSリマインドを送信できます。
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1.5">
                      <span className="text-xs font-extrabold text-indigo-600">STEP 1</span>
                      <h3 className="text-sm font-bold text-slate-900">GitHub Pagesで公開</h3>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        本アプリのコードをGitHubリポジトリにプッシュし、Settings &gt; Pages を有効化すると、発行されたURLをメンバー各自のスマホ・PCでブックマークして利用できます。
                      </p>
                    </div>
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1.5">
                      <span className="text-xs font-extrabold text-indigo-600">STEP 2</span>
                      <h3 className="text-sm font-bold text-slate-900">SecretsにAPIキーを登録</h3>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        GitHubリポジトリの Settings &gt; Secrets に、Twilio（SMS送信）とFirebaseの認証情報を登録することで、ソースコードに秘密鍵を残さず安全に運用できます。
                      </p>
                    </div>
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1.5">
                      <span className="text-xs font-extrabold text-indigo-600">STEP 3</span>
                      <h3 className="text-sm font-bold text-slate-900">毎朝9時に自動リマインド</h3>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        下のGitHub Actionsワークフローを <code className="bg-slate-200 px-1 rounded">.github/workflows/sms-reminder.yml</code> に配置すると、ブラウザを閉じていても3日前・1日前に自動送信されます。
                      </p>
                    </div>
                  </div>

                  {/* YAMLコードブロック */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-700">
                        .github/workflows/sms-reminder.yml
                      </span>
                      <button
                        onClick={() => copyToClipboard(githubActionsYaml, 'yaml')}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 transition-colors"
                      >
                        {copiedKey === 'yaml' ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            コピーしました
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            YAMLをコピー
                          </>
                        )}
                      </button>
                    </div>
                    <pre className="bg-slate-900 text-slate-100 rounded-xl p-4 text-xs overflow-x-auto leading-relaxed">
                      <code>{githubActionsYaml}</code>
                    </pre>
                  </div>

                  {/* Node.jsスクリプトブロック */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-700">
                        scripts/check-reminders.js
                      </span>
                      <button
                        onClick={() => copyToClipboard(reminderScriptJs, 'script')}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 transition-colors"
                      >
                        {copiedKey === 'script' ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            コピーしました
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            スクリプトをコピー
                          </>
                        )}
                      </button>
                    </div>
                    <pre className="bg-slate-900 text-slate-100 rounded-xl p-4 text-xs overflow-x-auto leading-relaxed">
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
          { id: 'tasks', label: 'タスク', icon: CheckCircle2 },
          { id: 'members', label: 'メンバー', icon: Users, badge: members.length },
          {
            id: 'sms',
            label: 'SMS通知',
            icon: MessageSquare,
            badge: unsentReminderCount > 0 ? unsentReminderCount : null,
            badgeUrgent: unsentReminderCount > 0
          },
          { id: 'deploy', label: 'GitHub', icon: GitBranch }
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`relative flex flex-col items-center gap-1 px-3 py-1.5 rounded-xl transition-colors ${
                isActive ? 'text-indigo-600' : 'text-slate-500'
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
          タスク作成 / 編集モーダル（要望④⑤⑥⑦）
      ==================================================================== */}
      {isTaskModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm overflow-y-auto">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-lg my-8 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">
                  {editingTask ? 'タスクを編集' : '新しいタスクを作成'}
                </h2>
                {!editingTask && (
                  <p className="text-xs text-indigo-600 font-medium mt-0.5 flex items-center gap-1">
                    <Smartphone className="w-3.5 h-3.5" />
                    作成すると該当者へSMS通知が自動送信されます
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
              {/* タイトル */}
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

              {/* 詳細 */}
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

              {/* リンク & 期限 */}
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

              {/* 期限の基準タイムゾーン選択（アリゾナ州メサ MST / 日本 JST） */}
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
                        onClick={() =>
                          setTaskForm((prev) => ({ ...prev, dueTimezone: tz.id }))
                        }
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

              {/* 該当者選択（「全員」または個別メンバー選択） */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2">
                  該当者 <span className="text-rose-500">*</span>
                </label>

                {/* 全員オプション */}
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
                        登録中のメンバー {members.length}名全員にSMS通知・各自の完了管理を行います
                      </p>
                    </div>
                  </div>
                  {taskForm.assigneeType === 'ALL' && (
                    <CheckCircle2 className="w-5 h-5 text-indigo-600 shrink-0" />
                  )}
                </button>

                {/* 個別メンバー選択 */}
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
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white font-bold text-sm shadow-md shadow-indigo-200 transition-all flex items-center gap-2"
                >
                  {editingTask ? <Check className="w-4 h-4" /> : <Send className="w-4 h-4" />}
                  {editingTask ? '変更を保存' : '作成してSMS通知'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====================================================================
          削除確認モーダル（alert/confirmの代わり）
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
              「<strong className="text-slate-900">{deleteConfirm.label}</strong>」を削除してもよろしいですか？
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