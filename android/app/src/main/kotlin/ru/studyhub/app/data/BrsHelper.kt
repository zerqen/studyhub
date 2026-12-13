package ru.studyhub.app.data

import kotlin.math.roundToInt

enum class SessionResultType(val wire: String, val label: String, val short: String) {
  AUTO("AUTO", "Автомат", "Автомат"),
  CREDIT("CREDIT", "Зачёт", "Зачёт"),
  PASSED("PASSED", "Сдано", "Сдано");

  companion object {
    fun fromWire(value: String?): SessionResultType? =
      entries.firstOrNull { it.wire == value }
  }
}

data class BrsMilestone(
  val key: String,
  val label: String,
  val short: String,
  val min: Double,
)

data class BrsNextMilestone(
  val label: String,
  val short: String,
  val min: Double,
  val remaining: Double,
)

data class BrsSummary(
  val total: Double,
  val maxTotal: Double,
  val percent: Float,
  val currentLabel: String,
  val currentGrade: String?,
  val passed: Boolean,
  val nextMilestone: BrsNextMilestone?,
  val milestones: List<BrsMilestone>,
)

object BrsHelper {
  fun roundPoints(n: Double): Double = (n * 100.0).roundToInt() / 100.0

  fun formatPoints(n: Double): String {
    val r = roundPoints(n)
    val asInt = r.toInt()
    return if (r == asInt.toDouble()) {
      asInt.toString()
    } else {
      String.format(java.util.Locale.US, "%.2f", r).trimEnd('0').trimEnd('.')
    }
  }

  fun isPhysicsSubject(name: String): Boolean = name.contains("физик", ignoreCase = true)

  fun defaultBrs(): BrsDataDto = BrsDataDto(
    enabled = true,
    maxTotal = 100.0,
    thresholds = BrsThresholdsDto(credit = null, grade3 = 60.0, grade4 = 75.0, grade5 = 85.0),
    entries = emptyList(),
  )

  fun isSubjectClosed(subject: SubjectDto): Boolean =
    SessionResultType.fromWire(subject.sessionResult) != null

  fun sessionBadgeText(result: String?, grade: Int?): String? {
    val meta = SessionResultType.fromWire(result) ?: return null
    return if (grade != null && grade in 2..5) "${meta.short} · $grade" else meta.short
  }

  fun milestones(t: BrsThresholdsDto): List<BrsMilestone> {
    val list = mutableListOf<BrsMilestone>()
    if (t.credit != null && t.credit > 0) list += BrsMilestone("credit", "Зачёт / допуск", "Зачёт", t.credit)
    if (t.grade3 != null && t.grade3 > 0) list += BrsMilestone("grade3", "Оценка «3»", "3", t.grade3)
    if (t.grade4 != null && t.grade4 > 0) list += BrsMilestone("grade4", "Оценка «4»", "4", t.grade4)
    if (t.grade5 != null && t.grade5 > 0) list += BrsMilestone("grade5", "Оценка «5»", "5", t.grade5)
    return list.sortedBy { it.min }
  }

  fun summary(brs: BrsDataDto): BrsSummary {
    val total = roundPoints(brs.entries.sumOf { it.points })
    val maxTotal = brs.maxTotal.coerceAtLeast(1.0)
    val percent = (total / maxTotal).toFloat().coerceIn(0f, 1f)
    val ms = milestones(brs.thresholds)

    var grade: String? = null
    var label = "Нет границ"
    var passed = false

    val t = brs.thresholds
    when {
      t.grade5 != null && total >= t.grade5 -> {
        grade = "5"; label = "Отлично (5)"; passed = true
      }
      t.grade4 != null && total >= t.grade4 -> {
        grade = "4"; label = "Хорошо (4)"; passed = true
      }
      t.grade3 != null && total >= t.grade3 -> {
        grade = "3"; label = "Удовл. (3)"; passed = true
      }
      t.credit != null && total >= t.credit -> {
        grade = "CREDIT"; label = "Зачёт / допуск"; passed = true
      }
      ms.isNotEmpty() -> {
        grade = "2"; label = "Ниже порога (${ms.first().short})"; passed = false
      }
    }

    val next = ms.firstOrNull { total < it.min }
    val nextMilestone = next?.let {
      BrsNextMilestone(
        label = it.label,
        short = it.short,
        min = it.min,
        remaining = roundPoints(it.min - total),
      )
    }

    return BrsSummary(
      total = total,
      maxTotal = maxTotal,
      percent = percent,
      currentLabel = label,
      currentGrade = grade,
      passed = passed,
      nextMilestone = nextMilestone,
      milestones = ms,
    )
  }
}
