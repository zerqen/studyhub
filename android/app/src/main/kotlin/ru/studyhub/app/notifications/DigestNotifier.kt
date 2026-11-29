package ru.studyhub.app.notifications

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.work.WorkManager
import java.time.Duration
import java.time.LocalDate
import java.time.ZonedDateTime
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import ru.studyhub.app.MainActivity
import ru.studyhub.app.StudyHubApplication
import ru.studyhub.app.data.AuthSession
import ru.studyhub.app.data.DateHelpers
import ru.studyhub.app.data.SrsEngine
import ru.studyhub.app.data.StudyHubSnapshot

data class DigestContent(
  val title: String,
  val body: String,
)

object DigestBuilder {
  private fun plural(n: Int, one: String, few: String, many: String): String {
    val m10 = n % 10
    val m100 = n % 100
    return when {
      m10 == 1 && m100 != 11 -> "$n $one"
      m10 in 2..4 && m100 !in 12..14 -> "$n $few"
      else -> "$n $many"
    }
  }

  fun buildMorning(
    snapshot: StudyHubSnapshot,
    showLessons: Boolean,
    today: LocalDate = DateHelpers.today(),
  ): DigestContent? {
    val openTasks = snapshot.tasks.filter { it.status != "DONE" && it.status != "CANCELLED" }
    val overdue = openTasks.filter { DateHelpers.isOverdue(it, today) }
    val todayTasks = openTasks.filter { DateHelpers.parseDateOnly(it.dueDate) == today }
    val dueCards = snapshot.questions.count { it.srsReps > 0 && SrsEngine.isDue(it.srsDue) }
    val upcomingExams = snapshot.subjects.filter { sub ->
      val d = DateHelpers.daysUntil(sub.examDate, today)
      d != null && d in 0L..3L
    }

    val lines = mutableListOf<String>()

    if (showLessons && snapshot.todayEvents.isNotEmpty()) {
      val first = snapshot.todayEvents.first()
      val timeStr = if (first.allDay) "весь день" else DateHelpers.formatEventTime(first.start)
      lines += "Первая пара: $timeStr ${first.title}"
    }

    if (overdue.isNotEmpty()) {
      lines += "Просрочено: ${plural(overdue.size, "дело", "дела", "дел")}"
    }

    val hwCount = todayTasks.count { it.kind == "HOMEWORK" }
    val otherCount = todayTasks.size - hwCount
    val todayParts = mutableListOf<String>()
    if (hwCount > 0) todayParts += "сдать ${plural(hwCount, "домашку", "домашки", "домашек")}"
    if (otherCount > 0) todayParts += plural(otherCount, "задача", "задачи", "задач")
    if (dueCards > 0) todayParts += "${plural(dueCards, "карточка", "карточки", "карточек")} к повтору"
    if (todayParts.isNotEmpty()) lines += todayParts.joinToString(" · ")

    for (exam in upcomingExams) {
      val days = DateHelpers.daysUntil(exam.examDate, today) ?: continue
      lines += if (days == 0L) {
        "Сегодня экзамен: ${exam.name}. Удачи!"
      } else {
        "Через ${plural(days.toInt(), "день", "дня", "дней")} экзамен: ${exam.name}"
      }
    }

    if (lines.isEmpty()) return null
    val title = when {
      overdue.isNotEmpty() -> "Дедлайны и планы на день"
      todayTasks.isNotEmpty() -> "Задачи на сегодня"
      else -> "Доброе утро · StudyHub"
    }
    return DigestContent(title = title, body = lines.joinToString("\n"))
  }

  fun buildEvening(
    snapshot: StudyHubSnapshot,
    showLessons: Boolean,
    today: LocalDate = DateHelpers.today(),
  ): DigestContent? {
    val tomorrow = today.plusDays(1)
    val openTasks = snapshot.tasks.filter { it.status != "DONE" && it.status != "CANCELLED" }
    val overdueCount = openTasks.count { DateHelpers.isOverdue(it, today) }
    val tomorrowTasks = openTasks.filter { DateHelpers.parseDateOnly(it.dueDate) == tomorrow }
    val dueCards = snapshot.questions.count { it.srsReps > 0 && SrsEngine.isDue(it.srsDue) }
    val tomorrowExam = snapshot.subjects.firstOrNull { DateHelpers.parseDateOnly(it.examDate) == tomorrow }

    val lines = mutableListOf<String>()
    if (tomorrowExam != null) {
      lines += "Завтра экзамен: ${tomorrowExam.name}"
    }

    val hw = tomorrowTasks.filter { it.kind == "HOMEWORK" }
    val subjectsById = snapshot.subjects.associateBy { it.id }
    for (t in hw.take(3)) {
      val subName = t.subjectId?.let { subjectsById[it]?.name }
      lines += if (subName != null) "ДЗ · $subName: ${t.title}" else "ДЗ: ${t.title}"
    }
    if (hw.size > 3) {
      lines += "и ещё ${plural(hw.size - 3, "домашка", "домашки", "домашек")}"
    }

    val otherTomorrow = tomorrowTasks.size - hw.size
    if (otherTomorrow > 0) {
      lines += "${plural(otherTomorrow, "задача", "задачи", "задач")} на завтра"
    }
    if (overdueCount > 0) {
      lines += "Висит просроченных: $overdueCount"
    }
    if (dueCards > 0) {
      lines += "${plural(dueCards, "карточка ждёт", "карточки ждут", "карточек ждут")} повторения"
    }
    if (showLessons && snapshot.calendarEvents.isNotEmpty()) {
      val hasLessonTomorrow = snapshot.calendarEvents.any { ev ->
        SrsEngine.isLessonKind(ev.kind) && ev.start.startsWith(tomorrow.toString())
      }
      if (hasLessonTomorrow && lines.isEmpty()) {
        lines += "Завтра есть пары по расписанию"
      }
    }

    if (lines.isEmpty()) return null
    val title = when {
      tomorrowExam != null -> "Завтра экзамен"
      hw.isNotEmpty() -> "На завтра ${plural(hw.size, "домашка", "домашки", "домашек")}"
      else -> "Вечернее напоминание"
    }
    return DigestContent(title = title, body = lines.joinToString("\n"))
  }

  fun buildTest(
    snapshot: StudyHubSnapshot,
    showLessons: Boolean,
    today: LocalDate = DateHelpers.today(),
  ): DigestContent {
    val morning = buildMorning(snapshot, showLessons, today)
    return if (morning != null) {
      DigestContent(title = "Проверка · ${morning.title}", body = morning.body)
    } else {
      DigestContent(
        title = "StudyHub",
        body = "Локальные уведомления работают! Утренние и вечерние сводки будут приходить даже без интернета.",
      )
    }
  }

  fun delayUntilNextMillis(
    hour: Int,
    minute: Int,
    now: ZonedDateTime = ZonedDateTime.now(),
  ): Long {
    var next = now.withHour(hour).withMinute(minute).withSecond(0).withNano(0)
    if (!next.isAfter(now.plusSeconds(60))) {
      next = next.plusDays(1)
    }
    return Duration.between(now, next).toMillis().coerceAtLeast(60_000L)
  }

  fun nextTriggerAtMillis(
    hour: Int,
    minute: Int,
    alreadySentToday: Boolean,
    now: ZonedDateTime = ZonedDateTime.now(),
  ): Long {
    var next = now.withHour(hour).withMinute(minute).withSecond(0).withNano(0)
    if (alreadySentToday || !next.isAfter(now.plusSeconds(5))) {
      next = next.plusDays(1)
    }
    return next.toInstant().toEpochMilli()
  }

  fun shouldCatchUp(
    hour: Int,
    minute: Int,
    lastSentDate: String,
    now: ZonedDateTime = ZonedDateTime.now(),
    windowHours: Long = 4L,
  ): Boolean {
    val today = now.toLocalDate()
    if (lastSentDate == today.toString()) return false
    val scheduled = today.atTime(hour, minute).atZone(now.zone)
    return !now.isBefore(scheduled) && now.isBefore(scheduled.plusHours(windowHours))
  }
}

object DigestNotifier {
  const val CHANNEL_ID = "studyhub_digests"
  const val MORNING_ID = 1001
  const val EVENING_ID = 1002
  const val TEST_ID = 1003

  fun ensureChannel(context: Context) {
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
    val channel = NotificationChannel(
      CHANNEL_ID,
      "Сводки и дедлайны",
      NotificationManager.IMPORTANCE_DEFAULT,
    ).apply {
      description = "Утренние сводки, вечерние напоминания о домашке и карточках"
    }
    manager.createNotificationChannel(channel)
  }

  fun show(context: Context, notificationId: Int, content: DigestContent) {
    ensureChannel(context)
    val nm = NotificationManagerCompat.from(context)
    if (!nm.areNotificationsEnabled()) return

    val intent = Intent(context, MainActivity::class.java).apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
    }
    val pendingIntent = PendingIntent.getActivity(
      context,
      notificationId,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    val notification = NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(android.R.drawable.ic_popup_reminder)
      .setContentTitle(content.title)
      .setContentText(content.body.lineSequence().firstOrNull().orEmpty())
      .setStyle(NotificationCompat.BigTextStyle().bigText(content.body))
      .setPriority(NotificationCompat.PRIORITY_DEFAULT)
      .setCategory(NotificationCompat.CATEGORY_REMINDER)
      .setContentIntent(pendingIntent)
      .setAutoCancel(true)
      .build()

    try {
      nm.notify(notificationId, notification)
    } catch (_: SecurityException) {
      // Android 13+ POST_NOTIFICATIONS permission not granted
    }
  }
}

class DigestAlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != DigestScheduler.ACTION_DIGEST_ALARM) return
    val slot = intent.getStringExtra(DigestScheduler.EXTRA_SLOT) ?: return
    val pendingResult = goAsync()
    val appContext = context.applicationContext
    CoroutineScope(SupervisorJob() + Dispatchers.IO).launch {
      try {
        DigestScheduler.handleAlarmFired(appContext, slot)
      } finally {
        pendingResult.finish()
      }
    }
  }
}

class DigestBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val action = intent.action ?: return
    if (action !in SUPPORTED_ACTIONS) return
    val pendingResult = goAsync()
    val app = context.applicationContext as? StudyHubApplication
    if (app == null) {
      pendingResult.finish()
      return
    }
    CoroutineScope(SupervisorJob() + Dispatchers.IO).launch {
      try {
        val session = app.sessionStore.current()
        DigestScheduler.deliverMissedIfAny(app, session)
        DigestScheduler.rescheduleAll(app, app.sessionStore.current())
      } finally {
        pendingResult.finish()
      }
    }
  }

  companion object {
    private val SUPPORTED_ACTIONS = setOf(
      Intent.ACTION_BOOT_COMPLETED,
      Intent.ACTION_MY_PACKAGE_REPLACED,
      Intent.ACTION_TIME_CHANGED,
      Intent.ACTION_TIMEZONE_CHANGED,
      AlarmManager.ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED,
    )
  }
}

object DigestScheduler {
  const val SLOT_MORNING = "morning"
  const val SLOT_EVENING = "evening"
  const val ACTION_DIGEST_ALARM = "ru.studyhub.app.ACTION_DIGEST_ALARM"
  const val EXTRA_SLOT = "slot"

  private const val LEGACY_WORK_MORNING = "studyhub_digest_morning"
  private const val LEGACY_WORK_EVENING = "studyhub_digest_evening"
  private const val REQ_MORNING = 4101
  private const val REQ_EVENING = 4102

  private fun pendingIntentFor(context: Context, slot: String): PendingIntent {
    val requestCode = if (slot == SLOT_MORNING) REQ_MORNING else REQ_EVENING
    val intent = Intent(context, DigestAlarmReceiver::class.java).apply {
      action = ACTION_DIGEST_ALARM
      putExtra(EXTRA_SLOT, slot)
    }
    return PendingIntent.getBroadcast(
      context,
      requestCode,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  private fun cancelLegacyWork(context: Context) {
    runCatching {
      val wm = WorkManager.getInstance(context)
      wm.cancelUniqueWork(LEGACY_WORK_MORNING)
      wm.cancelUniqueWork(LEGACY_WORK_EVENING)
    }
  }

  fun canUseExactAlarms(context: Context): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true
    val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return false
    return alarmManager.canScheduleExactAlarms()
  }

  fun scheduleSlot(
    context: Context,
    slot: String,
    hour: Int,
    minute: Int,
    alreadySentToday: Boolean,
  ) {
    val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
    val pi = pendingIntentFor(context, slot)
    alarmManager.cancel(pi)
    val triggerAt = DigestBuilder.nextTriggerAtMillis(hour, minute, alreadySentToday)
    if (canUseExactAlarms(context)) {
      try {
        alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi)
        return
      } catch (_: SecurityException) {
        // Fallback below if exact alarm permission was revoked between checks
      }
    }
    alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi)
  }

  fun cancelSlot(context: Context, slot: String) {
    val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
    alarmManager.cancel(pendingIntentFor(context, slot))
  }

  fun rescheduleAll(context: Context, session: AuthSession) {
    DigestNotifier.ensureChannel(context)
    cancelLegacyWork(context)
    if (!session.isLoggedIn) {
      cancelSlot(context, SLOT_MORNING)
      cancelSlot(context, SLOT_EVENING)
      return
    }
    val todayStr = DateHelpers.today().toString()
    if (session.notifMorningEnabled) {
      scheduleSlot(
        context = context,
        slot = SLOT_MORNING,
        hour = session.notifMorningHour,
        minute = session.notifMorningMinute,
        alreadySentToday = session.lastMorningDigestDate == todayStr,
      )
    } else {
      cancelSlot(context, SLOT_MORNING)
    }
    if (session.notifEveningEnabled) {
      scheduleSlot(
        context = context,
        slot = SLOT_EVENING,
        hour = session.notifEveningHour,
        minute = session.notifEveningMinute,
        alreadySentToday = session.lastEveningDigestDate == todayStr,
      )
    } else {
      cancelSlot(context, SLOT_EVENING)
    }
  }

  suspend fun handleAlarmFired(context: Context, slot: String) {
    val app = context.applicationContext as? StudyHubApplication ?: return
    val session = app.sessionStore.current()
    if (!session.isLoggedIn) return

    val today = DateHelpers.today()
    val todayStr = today.toString()

    if (slot == SLOT_MORNING && session.notifMorningEnabled) {
      if (session.lastMorningDigestDate != todayStr) {
        val snapshot = app.database.readSnapshot()
        DigestBuilder.buildMorning(snapshot, session.showLessons, today)?.let {
          DigestNotifier.show(context, DigestNotifier.MORNING_ID, it)
        }
        app.sessionStore.markDigestSent(SLOT_MORNING, todayStr)
      }
      scheduleSlot(
        context = context,
        slot = SLOT_MORNING,
        hour = session.notifMorningHour,
        minute = session.notifMorningMinute,
        alreadySentToday = true,
      )
    } else if (slot == SLOT_EVENING && session.notifEveningEnabled) {
      if (session.lastEveningDigestDate != todayStr) {
        val snapshot = app.database.readSnapshot()
        DigestBuilder.buildEvening(snapshot, session.showLessons, today)?.let {
          DigestNotifier.show(context, DigestNotifier.EVENING_ID, it)
        }
        app.sessionStore.markDigestSent(SLOT_EVENING, todayStr)
      }
      scheduleSlot(
        context = context,
        slot = SLOT_EVENING,
        hour = session.notifEveningHour,
        minute = session.notifEveningMinute,
        alreadySentToday = true,
      )
    }
  }

  suspend fun deliverMissedIfAny(context: Context, session: AuthSession) {
    val app = context.applicationContext as? StudyHubApplication ?: return
    if (!session.isLoggedIn) return

    val now = ZonedDateTime.now()
    val today = now.toLocalDate()
    val todayStr = today.toString()

    val catchUpMorning = session.notifMorningEnabled &&
      DigestBuilder.shouldCatchUp(
        hour = session.notifMorningHour,
        minute = session.notifMorningMinute,
        lastSentDate = session.lastMorningDigestDate,
        now = now,
      )
    val catchUpEvening = session.notifEveningEnabled &&
      DigestBuilder.shouldCatchUp(
        hour = session.notifEveningHour,
        minute = session.notifEveningMinute,
        lastSentDate = session.lastEveningDigestDate,
        now = now,
      )

    if (!catchUpMorning && !catchUpEvening) return
    val snapshot = app.database.readSnapshot()

    if (catchUpMorning) {
      DigestBuilder.buildMorning(snapshot, session.showLessons, today)?.let {
        DigestNotifier.show(context, DigestNotifier.MORNING_ID, it)
      }
      app.sessionStore.markDigestSent(SLOT_MORNING, todayStr)
    }

    if (catchUpEvening) {
      DigestBuilder.buildEvening(snapshot, session.showLessons, today)?.let {
        DigestNotifier.show(context, DigestNotifier.EVENING_ID, it)
      }
      app.sessionStore.markDigestSent(SLOT_EVENING, todayStr)
    }
  }
}
