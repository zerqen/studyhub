package ru.studyhub.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import ru.studyhub.app.data.BrsDataDto
import ru.studyhub.app.data.BrsEntryDto
import ru.studyhub.app.data.BrsHelper
import ru.studyhub.app.data.BrsThresholdsDto
import ru.studyhub.app.data.DateHelpers
import ru.studyhub.app.data.SessionResultType
import ru.studyhub.app.data.SubjectDto
import ru.studyhub.app.ui.components.StudyCard
import ru.studyhub.app.ui.theme.StudyHubThemeColors

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SessionCloseSheet(
  subject: SubjectDto,
  onDismiss: () -> Unit,
  onSave: (result: String?, grade: Int?, note: String?) -> Unit,
) {
  val colors = StudyHubThemeColors.current
  val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
  val initialResult = SessionResultType.fromWire(subject.sessionResult)
    ?: if (subject.type == "CREDIT") SessionResultType.CREDIT else SessionResultType.AUTO

  var result by remember(subject.id) { mutableStateOf(initialResult) }
  var grade by remember(subject.id) {
    mutableStateOf(subject.sessionGrade ?: if (initialResult == SessionResultType.CREDIT) null else 5)
  }
  var note by remember(subject.id) { mutableStateOf(subject.sessionNote.orEmpty()) }
  val needsGrade = result != SessionResultType.CREDIT

  ModalBottomSheet(
    onDismissRequest = onDismiss,
    sheetState = sheetState,
    containerColor = colors.surface,
  ) {
    Column(
      modifier = Modifier
        .fillMaxWidth()
        .verticalScroll(rememberScrollState())
        .navigationBarsPadding()
        .imePadding()
        .padding(horizontal = 20.dp, vertical = 8.dp),
      verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
      Column {
        Text("Закрыть к сессии", style = MaterialTheme.typography.headlineMedium, color = colors.fg)
        Text("${subject.emoji} ${subject.name}", style = MaterialTheme.typography.bodyMedium, color = colors.muted)
      }

      Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text("Результат", style = MaterialTheme.typography.labelLarge, color = colors.muted)
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
          SessionResultType.entries.forEach { r ->
            val selected = result == r
            Box(
              modifier = Modifier
                .weight(1f)
                .clip(RoundedCornerShape(12.dp))
                .background(if (selected) colors.success.copy(alpha = 0.14f) else colors.bg)
                .border(1.dp, if (selected) colors.success else colors.line, RoundedCornerShape(12.dp))
                .clickable {
                  result = r
                  if (r == SessionResultType.CREDIT) grade = null else if (grade == null) grade = 5
                }
                .padding(vertical = 12.dp),
              contentAlignment = Alignment.Center,
            ) {
              Text(
                text = r.label,
                style = MaterialTheme.typography.labelLarge,
                color = if (selected) colors.success else colors.fg,
              )
            }
          }
        }
      }

      if (needsGrade) {
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
          Text("Оценка", style = MaterialTheme.typography.labelLarge, color = colors.muted)
          Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf(5, 4, 3, null).forEach { g ->
              val selected = grade == g
              Box(
                modifier = Modifier
                  .weight(1f)
                  .clip(RoundedCornerShape(12.dp))
                  .background(if (selected) colors.accentSoft else colors.bg)
                  .border(1.dp, if (selected) colors.accent else colors.line, RoundedCornerShape(12.dp))
                  .clickable { grade = g }
                  .padding(vertical = 10.dp),
                contentAlignment = Alignment.Center,
              ) {
                Text(
                  text = g?.toString() ?: "Без",
                  style = MaterialTheme.typography.titleMedium,
                  color = if (selected) colors.accent else colors.fg,
                )
              }
            }
          }
        }
      }

      OutlinedTextField(
        value = note,
        onValueChange = { note = it.take(240) },
        label = { Text("Комментарий (необязательно)") },
        placeholder = { Text("По баллам БРС, за все лабы…") },
        singleLine = true,
        modifier = Modifier.fillMaxWidth(),
      )

      Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Button(
          onClick = {
            onSave(result.wire, if (needsGrade) grade else null, note.trim().ifBlank { null })
            onDismiss()
          },
          modifier = Modifier
            .weight(1f)
            .height(48.dp),
          shape = RoundedCornerShape(12.dp),
          colors = ButtonDefaults.buttonColors(containerColor = colors.accent),
        ) {
          Text("Сохранить", color = Color.White, style = MaterialTheme.typography.titleMedium)
        }
        if (subject.sessionResult != null) {
          OutlinedButton(
            onClick = {
              onSave(null, null, null)
              onDismiss()
            },
            modifier = Modifier.height(48.dp),
            shape = RoundedCornerShape(12.dp),
          ) {
            Text("Снять")
          }
        }
      }

      Spacer(modifier = Modifier.height(10.dp))
    }
  }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun BrsTabSection(
  subjectColor: Color,
  initial: BrsDataDto?,
  onSave: (BrsDataDto) -> Unit,
) {
  val colors = StudyHubThemeColors.current
  val brs = initial ?: BrsHelper.defaultBrs()
  val summary = remember(brs) { BrsHelper.summary(brs) }

  var title by remember { mutableStateOf("") }
  var pointsText by remember { mutableStateOf("") }
  var maxPointsText by remember { mutableStateOf("") }
  var noteText by remember { mutableStateOf("") }

  var configOpen by remember { mutableStateOf(false) }
  var cMax by remember(brs) { mutableStateOf(BrsHelper.formatPoints(brs.maxTotal)) }
  var cCredit by remember(brs) { mutableStateOf(brs.thresholds.credit?.let(BrsHelper::formatPoints).orEmpty()) }
  var c3 by remember(brs) { mutableStateOf(brs.thresholds.grade3?.let(BrsHelper::formatPoints).orEmpty()) }
  var c4 by remember(brs) { mutableStateOf(brs.thresholds.grade4?.let(BrsHelper::formatPoints).orEmpty()) }
  var c5 by remember(brs) { mutableStateOf(brs.thresholds.grade5?.let(BrsHelper::formatPoints).orEmpty()) }

  fun parseOpt(s: String): Double? {
    val clean = s.trim().replace(',', '.')
    if (clean.isEmpty()) return null
    val v = clean.toDoubleOrNull() ?: return null
    return if (v >= 0) BrsHelper.roundPoints(v) else null
  }

  Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
    StudyCard {
      Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(
          modifier = Modifier.fillMaxWidth(),
          horizontalArrangement = Arrangement.SpaceBetween,
          verticalAlignment = Alignment.Top,
        ) {
          Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
              Text(
                text = BrsHelper.formatPoints(summary.total),
                style = MaterialTheme.typography.headlineLarge,
                color = colors.fg,
              )
              Text(
                text = "/ ${BrsHelper.formatPoints(summary.maxTotal)} б.",
                style = MaterialTheme.typography.bodyMedium,
                color = colors.muted,
                modifier = Modifier.padding(bottom = 3.dp),
              )
            }
            val badgeColor = when (summary.currentGrade) {
              "5", "CREDIT" -> colors.success
              "4" -> colors.accent
              "3" -> colors.warning
              else -> colors.muted
            }
            Box(
              modifier = Modifier
                .clip(RoundedCornerShape(8.dp))
                .background(badgeColor.copy(alpha = 0.14f))
                .padding(horizontal = 8.dp, vertical = 3.dp),
            ) {
              Text(summary.currentLabel, style = MaterialTheme.typography.labelMedium, color = badgeColor)
            }
          }
          OutlinedButton(
            onClick = { configOpen = !configOpen },
            shape = RoundedCornerShape(10.dp),
          ) {
            Icon(Icons.Rounded.Settings, contentDescription = null, modifier = Modifier.size(16.dp))
            Spacer(modifier = Modifier.width(4.dp))
            Text(if (configOpen) "Скрыть" else "Границы")
          }
        }

        val next = summary.nextMilestone
        Text(
          text = when {
            next != null -> "До «${next.short}» (${BrsHelper.formatPoints(next.min)} б.) осталось ${BrsHelper.formatPoints(next.remaining)} б."
            summary.milestones.isNotEmpty() -> "Все установленные пороги пройдены!"
            else -> "Установи границы оценок, чтобы видеть остаток баллов"
          },
          style = MaterialTheme.typography.bodyMedium,
          color = colors.muted,
        )

        LinearProgressIndicator(
          progress = { summary.percent },
          modifier = Modifier
            .fillMaxWidth()
            .height(8.dp)
            .clip(RoundedCornerShape(4.dp)),
          color = if (summary.passed) colors.success else subjectColor,
          trackColor = colors.subtle,
        )

        if (summary.milestones.isNotEmpty()) {
          FlowRow(
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
          ) {
            summary.milestones.forEach { m ->
              val reached = summary.total >= m.min
              Surface(
                shape = RoundedCornerShape(8.dp),
                color = if (reached) colors.success.copy(alpha = 0.12f) else colors.bg,
                border = BorderStroke(1.dp, if (reached) colors.success.copy(alpha = 0.35f) else colors.line),
              ) {
                Row(
                  modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                  verticalAlignment = Alignment.CenterVertically,
                  horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                  if (reached) {
                    Icon(Icons.Rounded.Check, contentDescription = null, tint = colors.success, modifier = Modifier.size(13.dp))
                  }
                  Text(
                    text = "${m.short}: от ${BrsHelper.formatPoints(m.min)} б.",
                    style = MaterialTheme.typography.labelSmall,
                    color = if (reached) colors.success else colors.muted,
                  )
                }
              }
            }
          }
        }

        if (configOpen) {
          HorizontalDivider(color = colors.line)
          Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Границы оценок", style = MaterialTheme.typography.titleSmall, color = colors.fg)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
              OutlinedTextField(
                value = cMax,
                onValueChange = { cMax = it },
                label = { Text("Макс.") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                singleLine = true,
                modifier = Modifier.weight(1f),
              )
              OutlinedTextField(
                value = cCredit,
                onValueChange = { cCredit = it },
                label = { Text("Зачёт") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                singleLine = true,
                modifier = Modifier.weight(1f),
              )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
              OutlinedTextField(
                value = c3,
                onValueChange = { c3 = it },
                label = { Text("На 3") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                singleLine = true,
                modifier = Modifier.weight(1f),
              )
              OutlinedTextField(
                value = c4,
                onValueChange = { c4 = it },
                label = { Text("На 4") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                singleLine = true,
                modifier = Modifier.weight(1f),
              )
              OutlinedTextField(
                value = c5,
                onValueChange = { c5 = it },
                label = { Text("На 5") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                singleLine = true,
                modifier = Modifier.weight(1f),
              )
            }
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
              TextButton(onClick = { configOpen = false }) { Text("Отмена") }
              Button(
                onClick = {
                  val maxVal = parseOpt(cMax)?.takeIf { it > 0 } ?: return@Button
                  onSave(
                    brs.copy(
                      enabled = true,
                      maxTotal = maxVal,
                      thresholds = BrsThresholdsDto(
                        credit = parseOpt(cCredit),
                        grade3 = parseOpt(c3),
                        grade4 = parseOpt(c4),
                        grade5 = parseOpt(c5),
                      ),
                    ),
                  )
                  configOpen = false
                },
                shape = RoundedCornerShape(10.dp),
                colors = ButtonDefaults.buttonColors(containerColor = colors.accent),
              ) {
                Text("Сохранить границы", color = Color.White)
              }
            }
          }
        }
      }
    }

    StudyCard {
      Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text("Добавить баллы", style = MaterialTheme.typography.titleMedium, color = colors.fg)
        OutlinedTextField(
          value = title,
          onValueChange = { title = it.take(120) },
          label = { Text("Работа (лаба, КР, посещаемость…)") },
          singleLine = true,
          modifier = Modifier.fillMaxWidth(),
        )
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
          OutlinedTextField(
            value = pointsText,
            onValueChange = { pointsText = it },
            label = { Text("Баллы") },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
            singleLine = true,
            modifier = Modifier.weight(1f),
          )
          OutlinedTextField(
            value = maxPointsText,
            onValueChange = { maxPointsText = it },
            label = { Text("Из (необяз.)") },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
            singleLine = true,
            modifier = Modifier.weight(1f),
          )
        }
        OutlinedTextField(
          value = noteText,
          onValueChange = { noteText = it.take(300) },
          label = { Text("Комментарий (необязательно)") },
          singleLine = true,
          modifier = Modifier.fillMaxWidth(),
        )
        Button(
          onClick = {
            val t = title.trim()
            val p = pointsText.trim().replace(',', '.').toDoubleOrNull()
            if (t.isEmpty() || p == null) return@Button
            val entry = BrsEntryDto(
              id = "brs_${System.currentTimeMillis().toString(36)}",
              title = t,
              points = BrsHelper.roundPoints(p),
              maxPoints = parseOpt(maxPointsText),
              date = DateHelpers.formatIsoDate(DateHelpers.today()),
              note = noteText.trim().ifBlank { null },
            )
            onSave(brs.copy(enabled = true, entries = listOf(entry) + brs.entries))
            title = ""
            pointsText = ""
            maxPointsText = ""
            noteText = ""
          },
          enabled = title.trim().isNotEmpty() && pointsText.trim().replace(',', '.').toDoubleOrNull() != null,
          modifier = Modifier.fillMaxWidth(),
          shape = RoundedCornerShape(10.dp),
          colors = ButtonDefaults.buttonColors(containerColor = colors.accent),
        ) {
          Icon(Icons.Rounded.Add, contentDescription = null, tint = Color.White, modifier = Modifier.size(18.dp))
          Spacer(modifier = Modifier.width(6.dp))
          Text("Добавить баллы", color = Color.White)
        }
      }
    }

    StudyCard {
      Column(modifier = Modifier.padding(vertical = 4.dp)) {
        Text(
          text = "Начисления (${brs.entries.size})",
          style = MaterialTheme.typography.titleMedium,
          color = colors.fg,
          modifier = Modifier.padding(horizontal = 16.dp, vertical = 10.dp),
        )
        if (brs.entries.isEmpty()) {
          HorizontalDivider(color = colors.line)
          Text(
            text = "Пока нет записей. Добавь баллы выше.",
            style = MaterialTheme.typography.bodyMedium,
            color = colors.muted,
            modifier = Modifier.padding(16.dp),
          )
        } else {
          brs.entries.forEach { entry ->
            HorizontalDivider(color = colors.line)
            Row(
              modifier = Modifier
                .fillMaxWidth()
                .padding(start = 16.dp, end = 6.dp, top = 10.dp, bottom = 10.dp),
              verticalAlignment = Alignment.CenterVertically,
            ) {
              Column(modifier = Modifier.weight(1f)) {
                Text(entry.title, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium, color = colors.fg)
                val meta = listOfNotNull(
                  entry.date?.let { DateHelpers.formatShortDate(it) },
                  entry.note,
                ).joinToString(" · ")
                if (meta.isNotBlank()) {
                  Text(meta, style = MaterialTheme.typography.labelSmall, color = colors.muted)
                }
              }
              Text(
                text = buildString {
                  if (entry.points > 0) append("+")
                  append(BrsHelper.formatPoints(entry.points))
                  if (entry.maxPoints != null) append(" / ${BrsHelper.formatPoints(entry.maxPoints)}")
                  else append(" б.")
                },
                style = MaterialTheme.typography.titleSmall,
                color = if (entry.points >= 0) colors.fg else colors.danger,
              )
              IconButton(
                onClick = {
                  onSave(brs.copy(enabled = true, entries = brs.entries.filterNot { it.id == entry.id }))
                },
              ) {
                Icon(Icons.Rounded.DeleteOutline, contentDescription = "Удалить", tint = colors.muted, modifier = Modifier.size(18.dp))
              }
            }
          }
        }
      }
    }
  }
}
