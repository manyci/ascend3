package com.manyci.ascend

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
internal fun PlanScreen(
    snapshot: AppSnapshot,
    goal: String,
    proposalJson: String,
    onApproveProposal: () -> Unit,
    onDiscardProposal: () -> Unit,
    onGoalChange: (String) -> Unit,
    onGenerate: (String, List<String>, JSONObject) -> Unit,
    onRevise: (String, List<String>, List<String>, JSONObject) -> Unit,
    onToggleTask: (String) -> Unit,
    onPause: () -> Unit,
    onResume: () -> Unit,
    onBack: () -> Unit
) {
    val plan = remember(snapshot.planJson) { try { JSONObject(snapshot.planJson).takeIf { it.length() > 0 } } catch (_: Exception) { null } }
    val proposal = remember(proposalJson) { try { JSONObject(proposalJson).takeIf { it.length() > 0 } } catch (_: Exception) { null } }
    val proposedPlan = proposal?.optJSONObject("plan")
    val proposalMode = proposal?.optString("mode", "new") ?: "new"
    val planMentorIds = remember(plan?.optJSONArray("participatingMentorIds")?.toString()) {
        val array = plan?.optJSONArray("participatingMentorIds") ?: JSONArray()
        (0 until array.length()).map { array.optString(it) }.filter { it in setOf("barrett", "chico", "sean") }.toSet()
    }
    val planMentorSignature = planMentorIds.sorted().joinToString("|")
    var experience by rememberSaveable { mutableStateOf("") }
    var dailyMinutes by rememberSaveable { mutableIntStateOf(0) }
    var priorities by rememberSaveable { mutableStateOf("") }
    var personalPreferences by rememberSaveable { mutableStateOf("") }
    var routine by rememberSaveable { mutableStateOf("") }
    var limitations by rememberSaveable { mutableStateOf("") }
    var mentors by rememberSaveable(plan?.optString("id"), planMentorSignature) {
        mutableStateOf(planMentorIds.ifEmpty { setOf("barrett") })
    }
    var addMentors by rememberSaveable { mutableStateOf(emptySet<String>()) }
    var expandedDay by rememberSaveable { mutableIntStateOf(1) }
    var reviseText by rememberSaveable { mutableStateOf("") }
    var showRevise by rememberSaveable { mutableStateOf(false) }
    var replaceConfirm by rememberSaveable { mutableStateOf(false) }

    fun preferences(): JSONObject = JSONObject()
        .put("experienceLevel", experience)
        .put("dailyTimeMinutes", if (dailyMinutes > 0) dailyMinutes else JSONObject.NULL)
        .put("priorities", priorities.trim())
        .put("personalPreferences", personalPreferences.trim())
        .put("currentRoutine", routine.trim())
        .put("limitations", limitations.trim())

    val days = plan?.optJSONArray("days") ?: JSONArray()
    val status = plan?.optString("status", "active") ?: "none"
    val duration = plan?.optInt("durationDays", 30) ?: 30
    val currentDay = plan?.optInt("currentDay", 1) ?: 1
    val tasksTotal = (0 until days.length()).sumOf { days.optJSONObject(it)?.optJSONArray("tasks")?.length() ?: 0 }
    val tasksDone = (0 until days.length()).sumOf { dayIndex ->
        val tasks = days.optJSONObject(dayIndex)?.optJSONArray("tasks") ?: JSONArray()
        (0 until tasks.length()).count { taskIndex ->
            tasks.optJSONObject(taskIndex)?.optString("completionStatus") == "completed"
        }
    }
    val pct = if (tasksTotal <= 0) 0 else (tasksDone * 100 / tasksTotal)

    if (replaceConfirm) {
        AlertDialog(
            onDismissRequest = { replaceConfirm = false },
            title = { Text(localizedUiText("Заменить текущий план?")) },
            text = { Text(localizedUiText("Новый 30-дневный план заменит текущую программу на этом устройстве.")) },
            confirmButton = {
                TextButton(onClick = {
                    replaceConfirm = false
                    onGenerate(goal, mentors.toList(), preferences())
                }) { Text(localizedUiText("Создать новый")) }
            },
            dismissButton = { TextButton(onClick = { replaceConfirm = false }) { Text(localizedUiText("Отмена")) } }
        )
    }

    LazyColumn(
        Modifier.fillMaxSize(),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Назад", tint = Paper) }
                Column(Modifier.weight(1f)) {
                    Text(localizedUiText("ТВОЙ ПЛАН"), color = Orange, fontSize = 9.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.2.sp)
                    Text(localizedUiText("30 дней развития"), color = Paper, fontSize = 24.sp, fontWeight = FontWeight.Bold)
                }
            }
        }
        if (proposal != null && proposedPlan != null) {
            item {
                Panel {
                    SectionLabel(if (proposalMode == "revise") "ПРЕДЛОЖЕНИЕ ИЗМЕНЕНИЙ" else "НОВЫЙ ЧЕРНОВИК ПЛАНА")
                    Spacer(Modifier.height(6.dp))
                    Text(proposedPlan.optString("title", "Персональный план на 30 дней"), color = Paper, fontSize = 17.sp, fontWeight = FontWeight.Bold)
                    Text(proposedPlan.optString("description", "План от твоих AI-наставников готов к проверке."), color = Muted, fontSize = 12.sp, lineHeight = 17.sp)
                    Spacer(Modifier.height(7.dp))
                    val mentorList = proposedPlan.optJSONArray("participatingMentorIds") ?: JSONArray()
                    Row(horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                        for (i in 0 until mentorList.length()) {
                            val mentorId = mentorList.optString(i)
                            Text(mentorId.replaceFirstChar(Char::uppercase), color = mentorColor(mentorId), fontSize = 10.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                    Spacer(Modifier.height(10.dp))
                    AccentButton(localizedUiText("Подтвердить и активировать"), onApproveProposal, Modifier.fillMaxWidth())
                    Spacer(Modifier.height(5.dp))
                    OutlineAction(localizedUiText("Отклонить предложение"), onDiscardProposal, Modifier.fillMaxWidth())
                }
            }
        }
        if (plan == null) {
            item {
                Panel {
                    Text(localizedUiText("Создай персональную программу"), color = Paper, fontSize = 17.sp, fontWeight = FontWeight.Bold)
                    Text(localizedUiText("Опиши цель и выбери наставников. ASCEND составит последовательный план на 30 дней."), color = Muted, fontSize = 12.sp, lineHeight = 18.sp)
                    Spacer(Modifier.height(12.dp))
                    OutlinedTextField(value = goal, onValueChange = onGoalChange, modifier = Modifier.fillMaxWidth(), label = { Text(localizedUiText("Твоя цель")) }, minLines = 3, maxLines = 5)
                    Spacer(Modifier.height(12.dp))
                    Text(localizedUiText("УРОВЕНЬ"), color = Muted, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        FilterChip(selected = experience.isBlank(), onClick = { experience = "" }, label = { Text(localizedUiText("Любой"), fontSize = 10.sp) })
                        listOf("beginner" to "Начинающий", "intermediate" to "Средний", "advanced" to "Продвинутый").forEach { (id, label) ->
                            FilterChip(selected = experience == id, onClick = { experience = id }, label = { Text(label, fontSize = 10.sp) })
                        }
                    }
                    Spacer(Modifier.height(10.dp))
                    Text(localizedUiText("ВРЕМЯ В ДЕНЬ"), color = Muted, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf(0, 10, 20, 30, 45, 60).forEach { minutes ->
                            FilterChip(selected = dailyMinutes == minutes, onClick = { dailyMinutes = minutes }, label = { Text(if (minutes == 0) "Любое" else "$minutes мин", fontSize = 9.sp) })
                        }
                    }
                    PlanPreferences(priorities, { priorities = it }, personalPreferences, { personalPreferences = it }, routine, { routine = it }, limitations, { limitations = it })
                    Spacer(Modifier.height(10.dp))
                    Text(localizedUiText("НАСТАВНИКИ"), color = Muted, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                    MentorChecks(mentors, { mentors = it })
                    Spacer(Modifier.height(12.dp))
                    AccentButton(localizedUiText("Создать 30-дневный план"), { onGenerate(goal, mentors.toList(), preferences()) }, Modifier.fillMaxWidth(), goal.trim().length >= 3 && mentors.isNotEmpty())
                }
            }
        } else {
            item {
                Panel {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            SectionLabel(localizedUiText("ДЕНЬ ") + currentDay + " ИЗ " + duration)
                            Text(plan.optString("title", "Твой персональный план"), color = Paper, fontSize = 19.sp, fontWeight = FontWeight.Bold)
                        }
                        Text(pct.toString() + "%", color = Orange, fontSize = 25.sp, fontWeight = FontWeight.Bold)
                    }
                    Spacer(Modifier.height(8.dp))
                    Box(Modifier.fillMaxWidth().height(8.dp).clip(CircleShape).background(Line)) {
                        Box(Modifier.fillMaxWidth(pct / 100f).height(8.dp).clip(CircleShape).background(Orange))
                    }
                    Spacer(Modifier.height(8.dp))
                    Text(plan.optString("description"), color = Muted, fontSize = 12.sp, lineHeight = 18.sp)
                    Spacer(Modifier.height(8.dp))
                    Text(tasksDone.toString() + " из " + tasksTotal + " заданий выполнено", color = Orange, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                    val roster = plan.optJSONArray("participatingMentorIds") ?: JSONArray()
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        for (i in 0 until roster.length()) {
                            val id = roster.optString(i)
                            Text(id.replaceFirstChar(Char::uppercase), color = mentorColor(id), fontSize = 10.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
            if (status == "paused") {
                item {
                    Panel {
                        Text(localizedUiText("План приостановлен"), color = Orange, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                        Text(localizedUiText("Оставшиеся дни сохраняются. Продолжи, когда будешь готов."), color = Muted, fontSize = 11.sp)
                        AccentButton(localizedUiText("Продолжить план"), onResume, Modifier.fillMaxWidth())
                    }
                }
            } else if (status == "completed") {
                item {
                    Panel {
                        Text(localizedUiText("30-дневный цикл завершён"), color = Green, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                        Text(localizedUiText("Время оценить прогресс и начать следующий цикл."), color = Muted, fontSize = 11.sp)
                        val summary = plan.optJSONObject("completionSummary")
                        Text(localizedUiText("Выполнено заданий: ") + (summary?.optInt("completedTasks") ?: tasksDone) + " / " + (summary?.optInt("totalTasks") ?: tasksTotal), color = Paper, fontSize = 12.sp)
                        AccentButton(localizedUiText("Начать следующий цикл"), {
                            onGenerate("Продолжить развитие по результатам предыдущего 30-дневного плана", mentors.toList(), preferences())
                        }, Modifier.fillMaxWidth())
                    }
                }
            } else {
                item { OutlineAction(localizedUiText("Приостановить план"), onPause, Modifier.fillMaxWidth()) }
            }
            item {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    SectionLabel(localizedUiText("ПРОГРАММА НА 30 ДНЕЙ"))
                    Spacer(Modifier.weight(1f))
                    TextButton(onClick = { showRevise = !showRevise }, enabled = status == "active") { Text(if (showRevise) "Скрыть правки" else "Изменить план", color = Orange, fontSize = 11.sp) }
                }
            }
            if (showRevise) {
                item {
                    Panel {
                        Text(localizedUiText("Что нужно изменить?"), color = Paper, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                        OutlinedTextField(value = reviseText, onValueChange = { reviseText = it.take(2000) }, modifier = Modifier.fillMaxWidth(), minLines = 3, label = { Text(localizedUiText("Пожелания к обновлению")) })
                        Spacer(Modifier.height(8.dp))
                        PlanPreferences(priorities, { priorities = it }, personalPreferences, { personalPreferences = it }, routine, { routine = it }, limitations, { limitations = it })
                        Text(localizedUiText("НАСТАВНИКИ, ЧЬИ ЗАДАНИЯ НУЖНО ИЗМЕНИТЬ"), color = Muted, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                        MentorChecks(mentors, { selected ->
                            mentors = selected
                            addMentors = addMentors - selected
                        }, planMentorIds)
                        Spacer(Modifier.height(8.dp))
                        Text(localizedUiText("ДОБАВИТЬ НАСТАВНИКОВ В ПЛАН"), color = Muted, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                        MentorChecks(addMentors, { selected ->
                            addMentors = selected - mentors
                        }, setOf("barrett", "chico", "sean") - planMentorIds)
                        AccentButton(localizedUiText("Обновить план"), {
                            onRevise(reviseText, mentors.toList(), addMentors.toList(), preferences())
                            showRevise = false
                            reviseText = ""
                            addMentors = emptySet()
                        }, Modifier.fillMaxWidth(), reviseText.trim().length >= 3 && (mentors.isNotEmpty() || addMentors.isNotEmpty()))
                    }
                }
            }
            items((0 until days.length()).toList(), key = { it }) { index ->
                val day = days.optJSONObject(index) ?: JSONObject()
                val dayNum = day.optInt("dayNumber", index + 1)
                val tasks = day.optJSONArray("tasks") ?: JSONArray()
                val dayDone = (0 until tasks.length()).count { i ->
                    tasks.optJSONObject(i)?.optString("completionStatus") == "completed"
                }
                val canToggleDay = status == "active" && dayNum <= currentDay
                val isOpen = expandedDay == dayNum
                Panel(Modifier.clickable { expandedDay = if (isOpen) 0 else dayNum }) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(localizedUiText("ДЕНЬ ") + dayNum + " · " + day.optString("title", "День " + dayNum), color = Paper, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                            Text(day.optString("description"), color = Muted, fontSize = 11.sp, maxLines = 2)
                        }
                        Text(dayDone.toString() + "/" + tasks.length(), color = Orange, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                        Icon(Icons.Filled.ChevronRight, null, tint = Muted, modifier = Modifier.size(15.dp))
                    }
                    if (isOpen) {
                        Spacer(Modifier.height(8.dp))
                        if (day.optBoolean("isRecovery") && tasks.length() == 0) {
                            Text(localizedUiText("День восстановления · ") + day.optString("description"), color = Muted, fontSize = 12.sp)
                        }
                        for (i in 0 until tasks.length()) {
                            val task = tasks.optJSONObject(i) ?: continue
                            val id = task.optString("id")
                            val done = task.optString("completionStatus") == "completed"
                            Row(
                                Modifier.fillMaxWidth()
                                    .clickable(enabled = canToggleDay) { onToggleTask(id) }
                                    .padding(vertical = 9.dp),
                                verticalAlignment = Alignment.Top
                            ) {
                                Checkbox(checked = done, enabled = canToggleDay, onCheckedChange = { onToggleTask(id) })
                                Column(Modifier.weight(1f)) {
                                    Text(task.optString("title"), color = if (done) Muted else Paper, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                    Text(task.optString("description"), color = Muted, fontSize = 11.sp, lineHeight = 15.sp)
                                    val mentor = task.optString("mentorId")
                                    Text(mentor.replaceFirstChar(Char::uppercase) + " · " + task.optInt("estimatedDuration", 5) + " мин", color = mentorColor(mentor), fontSize = 9.sp)
                                    val instructions = task.optJSONArray("instructions")
                                    if (instructions != null && instructions.length() > 0) {
                                        Text((0 until instructions.length()).joinToString("\n") { (it + 1).toString() + ". " + instructions.optString(it) }, color = Muted, fontSize = 10.sp, lineHeight = 14.sp)
                                    }
                                }
                            }
                            Divider(color = Line)
                        }
                    }
                }
            }
            item {
                OutlineAction(localizedUiText("Создать новый план"), { replaceConfirm = true }, Modifier.fillMaxWidth())
            }
        }
    }
}

@Composable
private fun PlanPreferences(
    priorities: String, onPriorities: (String) -> Unit,
    personalPreferences: String, onPersonalPreferences: (String) -> Unit,
    routine: String, onRoutine: (String) -> Unit,
    limitations: String, onLimitations: (String) -> Unit
) {
    OutlinedTextField(value = priorities, onValueChange = onPriorities, modifier = Modifier.fillMaxWidth(), label = { Text(localizedUiText("Приоритеты")) }, singleLine = true)
    Spacer(Modifier.height(7.dp))
    OutlinedTextField(value = personalPreferences, onValueChange = onPersonalPreferences, modifier = Modifier.fillMaxWidth(), label = { Text(localizedUiText("Личные предпочтения")) }, singleLine = true)
    Spacer(Modifier.height(7.dp))
    OutlinedTextField(value = routine, onValueChange = onRoutine, modifier = Modifier.fillMaxWidth(), label = { Text(localizedUiText("Текущая рутина")) }, singleLine = true)
    Spacer(Modifier.height(7.dp))
    OutlinedTextField(value = limitations, onValueChange = onLimitations, modifier = Modifier.fillMaxWidth(), label = { Text(localizedUiText("Ограничения или травмы")) }, singleLine = true)
}

@Composable
private fun MentorChecks(
    selected: Set<String>,
    onSelected: (Set<String>) -> Unit,
    allowed: Set<String> = setOf("barrett", "chico", "sean")
) {
    listOf("barrett" to "Barrett", "chico" to "Chico", "sean" to "Sean").forEach { (id, name) ->
        Row(verticalAlignment = Alignment.CenterVertically) {
            Checkbox(
                checked = id in selected,
                enabled = id in allowed,
                onCheckedChange = { onSelected(if (it) selected + id else selected - id) }
            )
            Text(name, color = if (id in allowed) mentorColor(id) else Muted, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
        }
    }
}

internal fun mentorColor(id: String): Color = when (id) {
    "chico" -> Color(0xFF38BDF8)
    "sean" -> Color(0xFFA78BFA)
    else -> Color(0xFFFF6B1A)
}
