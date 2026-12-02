package com.manyci.ascend

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Backup
import androidx.compose.material.icons.filled.DeleteForever
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Settings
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
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
internal fun ProgressScreen(
    snapshot: AppSnapshot,
    onOpenPlan: () -> Unit,
    onOpenPhotos: () -> Unit,
    onOpenAchievements: () -> Unit
) {
    val level = progressionDisplay(snapshot.xp, snapshot.progressionMode)
    val today = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
    val lastSeven = (0..6).map { offset ->
        val date = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(System.currentTimeMillis() - offset * 86_400_000L))
        date to snapshot.history.filter { item ->
            SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(item.timestamp)) == date
        }.sumOf { it.xp }
    }.reversed()
    val maxXp = lastSeven.maxOfOrNull { it.second }?.coerceAtLeast(1) ?: 1
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item { ScreenTitle(localizedUiText("Твой прогресс"), "Статистика, достижения и динамика привычек") }
        item {
            Panel {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        SectionLabel(if (level.looksmaxxing) "ТЕКУЩИЙ ТИР" else "ТЕКУЩИЙ УРОВЕНЬ")
                        Text(level.primaryLabel, color = Paper, fontSize = 32.sp, fontWeight = FontWeight.Bold)
                        if (level.looksmaxxing) Text(level.subLabel, color = Muted, fontSize = 10.sp)
                        Text(snapshot.xp.toString() + " XP", color = Orange, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                    }
                    Column(horizontalAlignment = Alignment.End) {
                        Text(localizedUiText("СЕРИЯ"), color = Muted, fontSize = 9.sp)
                        Text("🔥 " + snapshot.streak, color = Paper, fontSize = 24.sp, fontWeight = FontWeight.Bold)
                        Text(localizedUiText("Рекорд: ") + snapshot.bestStreak, color = Muted, fontSize = 10.sp)
                    }
                }
                Spacer(Modifier.height(10.dp))
                Box(Modifier.fillMaxWidth().height(8.dp).clip(CircleShape).background(Line)) {
                    Box(Modifier.fillMaxWidth(level.percent / 100f).height(8.dp).clip(CircleShape).background(Orange))
                }
                Text(level.into.toString() + " / " + level.need + " XP до " + level.nextLabel, color = Muted, fontSize = 10.sp)
            }
        }
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                StatCard(localizedUiText("ЗАДАНИЯ"), snapshot.statsTasks.toString(), Modifier.weight(1f))
                StatCard(localizedUiText("ГАЙДЫ"), snapshot.statsGuides.toString(), Modifier.weight(1f))
            }
        }
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                StatCard(localizedUiText("ИДЕАЛЬНЫЕ ДНИ"), snapshot.statsPerfect.toString(), Modifier.weight(1f))
                StatCard(localizedUiText("ФОТОЧЕК-ИНЫ"), snapshot.statsPhotos.toString(), Modifier.weight(1f))
            }
        }
        item {
            Panel {
                SectionLabel(localizedUiText("XP ЗА ПОСЛЕДНИЕ 7 ДНЕЙ"))
                Spacer(Modifier.height(12.dp))
                Row(Modifier.fillMaxWidth().height(120.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.Bottom) {
                    lastSeven.forEach { (date, xp) ->
                        Column(Modifier.weight(1f).fillMaxHeight(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Bottom) {
                            Text(xp.toString(), color = Muted, fontSize = 8.sp)
                            Box(
                                Modifier.fillMaxWidth().weight(1f).padding(top = 5.dp).clip(RoundedCornerShape(topStart = 5.dp, topEnd = 5.dp))
                                    .background(Line),
                                contentAlignment = Alignment.BottomCenter
                            ) {
                                Box(Modifier.fillMaxWidth().fillMaxHeight(xp.toFloat() / maxXp.toFloat()).clip(RoundedCornerShape(topStart = 5.dp, topEnd = 5.dp)).background(Orange))
                            }
                            Spacer(Modifier.height(5.dp))
                            Text(date.takeLast(2), color = Muted, fontSize = 9.sp)
                        }
                    }
                }
            }
        }
        item {
            Panel {
                SectionLabel(localizedUiText("ИСТОРИЯ АКТИВНОСТИ"))
                if (snapshot.history.isEmpty()) {
                    Text(localizedUiText("Выполняй задания и изучай гайды — история появится здесь."), color = Muted, fontSize = 12.sp)
                } else {
                    snapshot.history.take(12).forEach { item ->
                        Row(Modifier.fillMaxWidth().padding(vertical = 7.dp), verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(item.title, color = Paper, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                Text(item.type.uppercase(Locale.getDefault()), color = Muted, fontSize = 9.sp)
                            }
                            if (item.xp > 0) Text("+" + item.xp + " XP", color = Green, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                        }
                        Divider(color = Line)
                    }
                }
            }
        }
        item {
            OutlineAction(localizedUiText("Достижения · ") + snapshot.achievements.size + " / " + R10_ACHIEVEMENTS.size, onOpenAchievements, Modifier.fillMaxWidth())
            OutlineAction(localizedUiText("Открыть 30-дневный план"), onOpenPlan, Modifier.fillMaxWidth())
            Spacer(Modifier.height(4.dp))
            OutlineAction(localizedUiText("Фото прогресса · ") + snapshot.photos.size, onOpenPhotos, Modifier.fillMaxWidth())
        }
    }
}

@Composable
private fun StatCard(label: String, value: String, modifier: Modifier = Modifier) {
    Panel(modifier) {
        Text(localizedUiText(label), color = Muted, fontSize = 9.sp, letterSpacing = 0.6.sp)
        Spacer(Modifier.height(5.dp))
        Text(value, color = Paper, fontSize = 24.sp, fontWeight = FontWeight.Bold)
    }
}

private data class ProgressLevel(val level: Int, val into: Int, val need: Int, val percent: Int)
private fun progressLevel(xp: Int): ProgressLevel {
    fun total(level: Int): Double {
        val n = level - 1
        return 100.0 * n + 12.5 * n * (n - 1)
    }
    var level = 1
    while (total(level + 1) <= xp && level < 500) level++
    val base = total(level).toInt()
    val next = total(level + 1).toInt()
    val need = (next - base).coerceAtLeast(1)
    val into = (xp - base).coerceAtLeast(0)
    return ProgressLevel(level, into, need, ((into.toDouble() / need) * 100).toInt().coerceIn(0, 100))
}

@Composable
internal fun ProfileScreen(
    snapshot: AppSnapshot,
    onOpenSettings: () -> Unit,
    onSaveNickname: (String) -> Unit,
    onOpenAchievements: () -> Unit
) {
    var editing by rememberSaveable(snapshot.nickname) { mutableStateOf(snapshot.nickname) }
    var editMode by rememberSaveable { mutableStateOf(false) }
    val level = progressionDisplay(snapshot.xp, snapshot.progressionMode)
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item { ScreenTitle(localizedUiText("Профиль"), "Твои данные ASCEND", trailing = { IconButton(onClick = onOpenSettings) { Icon(Icons.Filled.Settings, "Настройки", tint = Orange) } }) }
        item {
            Panel {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(62.dp).clip(CircleShape).background(SurfaceTwo), contentAlignment = Alignment.Center) {
                        Text(snapshot.nickname.take(1).uppercase(), color = Orange, fontSize = 26.sp, fontWeight = FontWeight.Bold)
                    }
                    Spacer(Modifier.width(14.dp))
                    Column(Modifier.weight(1f)) {
                        Text(snapshot.nickname, color = Paper, fontSize = 19.sp, fontWeight = FontWeight.Bold)
                        Text(
                            if (level.looksmaxxing) "Ascender · " + level.primaryLabel + " · уровень " + level.level
                            else "Ascender · уровень " + level.level,
                            color = Muted, fontSize = 11.sp
                        )
                    }
                    IconButton(onClick = { editMode = !editMode }) { Icon(Icons.Filled.Edit, null, tint = Orange) }
                }
                if (editMode) {
                    Spacer(Modifier.height(10.dp))
                    OutlinedTextField(value = editing, onValueChange = { editing = it.take(32) }, modifier = Modifier.fillMaxWidth(), label = { Text(localizedUiText("Имя")) }, singleLine = true)
                    Spacer(Modifier.height(8.dp))
                    AccentButton(localizedUiText("Сохранить имя"), { onSaveNickname(editing); editMode = false }, Modifier.fillMaxWidth(), editing.trim().length >= 2)
                }
            }
        }
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                StatCard(localizedUiText("ОПЫТ"), snapshot.xp.toString() + " XP", Modifier.weight(1f))
                StatCard(localizedUiText("СЕРИЯ"), snapshot.streak.toString() + " дней", Modifier.weight(1f))
            }
        }
        item {
            Panel {
                SectionLabel(localizedUiText("ДОСТИЖЕНИЯ"))
                SettingRow(localizedUiText("Разблокировано: ") + snapshot.achievements.size + " / " + R10_ACHIEVEMENTS.size, onOpenAchievements)
            }
        }
        item {
            Panel {
                SectionLabel(localizedUiText("НАСТРОЙКИ И ДАННЫЕ"))
                SettingRow(localizedUiText("Настройки интерфейса и приватности"), onOpenSettings)
            }
        }
        item {
            Panel {
                SectionLabel(localizedUiText("О ASCEND"))
                Text("ASCEND Native · R10", color = Paper, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                Text(localizedUiText("Нативная версия программы саморазвития: тренировки, уход, стиль, привычки и AI-наставники."), color = Muted, fontSize = 12.sp, lineHeight = 18.sp)
            }
        }
    }
}

@Composable
private fun SettingRow(title: String, onClick: () -> Unit) {
    Row(Modifier.fillMaxWidth().clickable { onClick() }.padding(vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(localizedUiText(title), color = Paper, fontSize = 12.sp, modifier = Modifier.weight(1f))
        Text(localizedUiText("Открыть  ›"), color = Orange, fontSize = 11.sp)
    }
}

@Composable
private fun MentorSettingSlider(
    mentorId: String,
    settingKey: String,
    label: String,
    value: Int,
    onSave: (Int) -> Unit
) {
    var sliderValue by remember(mentorId, settingKey) { mutableFloatStateOf(value.toFloat()) }
    LaunchedEffect(value) { sliderValue = value.toFloat() }
    Column(Modifier.fillMaxWidth().padding(vertical = 3.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(localizedUiText(label), color = Paper, fontSize = 11.sp, modifier = Modifier.weight(1f))
            Text("${sliderValue.toInt()} / 100", color = Muted, fontSize = 10.sp)
        }
        Slider(
            value = sliderValue,
            onValueChange = { sliderValue = it },
            onValueChangeFinished = { onSave(sliderValue.toInt().coerceIn(0, 100)) },
            valueRange = 0f..100f,
            steps = 19
        )
    }
}

@Composable
internal fun SettingsScreen(
    snapshot: AppSnapshot,
    onBack: () -> Unit,
    onSetTheme: (String) -> Unit,
    onSetLanguage: (String) -> Unit,
    onSetProgressionMode: (String) -> Unit,
    onSetMentorSetting: (String, String, Int) -> Unit,
    onToggle: (String, Boolean) -> Unit,
    onSetNotifications: (Boolean) -> Unit,
    onSetNotificationTime: (String) -> Unit,
    onTestNotification: () -> Unit,
    onExport: () -> Unit,
    onImport: () -> Unit,
    onErase: () -> Unit
) {
    var confirmErase by rememberSaveable { mutableStateOf(false) }
    if (confirmErase) {
        AlertDialog(
            onDismissRequest = { confirmErase = false },
            title = { Text(localizedUiText("Удалить локальные данные?")) },
            text = { Text(localizedUiText("Будут удалены прогресс, история чатов и сохранённый план на этом устройстве. Это действие нельзя отменить.")) },
            confirmButton = {
                TextButton(onClick = { confirmErase = false; onErase() }) { Text(localizedUiText("Удалить"), color = Color(0xFFF87171)) }
            },
            dismissButton = { TextButton(onClick = { confirmErase = false }) { Text(localizedUiText("Отмена")) } }
        )
    }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item {
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Назад", tint = Paper) }
                ScreenTitle(localizedUiText("Настройки"), "Внешний вид, язык и конфиденциальность")
            }
        }
        item {
            Panel {
                SectionLabel(localizedUiText("ВНЕШНИЙ ВИД"))
                Text(localizedUiText("ТЕМА"), color = Muted, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(selected = snapshot.theme == "dark", onClick = { onSetTheme("dark") }, label = { Text(localizedUiText("Тёмная")) })
                    FilterChip(selected = snapshot.theme == "light", onClick = { onSetTheme("light") }, label = { Text(localizedUiText("Светлая")) })
                }
                ToggleSetting(localizedUiText("Текстура плёнки"), "Лёгкий зернистый фон", snapshot.grain) { onToggle("grain", it) }
                ToggleSetting(localizedUiText("Уменьшить анимацию"), "Сократить движение интерфейса", snapshot.reduceMotion) { onToggle("reduceMotion", it) }
            }
        }
        item {
            val context = androidx.compose.ui.platform.LocalContext.current
            val parts = snapshot.notificationTime.split(":")
            val hour = parts.getOrNull(0)?.toIntOrNull() ?: 20
            val minute = parts.getOrNull(1)?.toIntOrNull() ?: 0
            Panel {
                SectionLabel(localizedUiText("УВЕДОМЛЕНИЯ"))
                ToggleSetting(localizedUiText("Ежедневное напоминание"), "Напомнить о незакрытых заданиях, даже когда ASCEND закрыт", snapshot.notificationsEnabled, onSetNotifications)
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(localizedUiText("Время напоминания"), color = Paper, fontSize = 12.sp)
                        Text(localizedUiText("Каждый день · местное время"), color = Muted, fontSize = 10.sp)
                    }
                    TextButton(onClick = {
                        android.app.TimePickerDialog(context, { _, h, m -> onSetNotificationTime(String.format(java.util.Locale.US, "%02d:%02d", h, m)) }, hour, minute, true).show()
                    }) { Text(snapshot.notificationTime, color = Orange, fontWeight = FontWeight.Bold) }
                }
                OutlineAction(localizedUiText("Отправить тестовое уведомление"), onTestNotification, Modifier.fillMaxWidth())
                Text(localizedUiText("Напоминание появляется, только если на сегодня остались незакрытые задания. На Android 13 и новее нужно разрешить уведомления."), color = Muted, fontSize = 10.sp, lineHeight = 15.sp)
            }
        }
        item {
            Panel {
                SectionLabel(localizedUiText("РЕЖИМ ПРОГРЕССА"))
                Text(
                    "Режим меняет только отображение уровня и контекст наставников. Накопленный XP и реальные уровни остаются прежними.",
                    color = Muted, fontSize = 11.sp, lineHeight = 16.sp
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(
                        selected = snapshot.progressionMode == "standard",
                        onClick = { onSetProgressionMode("standard") },
                        label = { Text("Standard") }
                    )
                    FilterChip(
                        selected = snapshot.progressionMode == "looksmaxxing",
                        onClick = { onSetProgressionMode("looksmaxxing") },
                        label = { Text("Looksmaxxing") }
                    )
                }
                Text(
                    if (snapshot.progressionMode == "looksmaxxing")
                        "Тиры: SUB 3 → SUB 5 → LTN → MTN → HTN → CHADLITE → CHAD"
                    else "Обычное отображение уровней ASCEND",
                    color = Muted, fontSize = 10.sp, lineHeight = 14.sp
                )
            }
        }
        item {
            Panel {
                SectionLabel(localizedUiText("ЯЗЫК"))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(selected = snapshot.language == "ru", onClick = { onSetLanguage("ru") }, label = { Text(localizedUiText("Русский")) })
                    FilterChip(selected = snapshot.language == "en", onClick = { onSetLanguage("en") }, label = { Text("English") })
                }
            }
        }
        item {
            Panel {
                SectionLabel(localizedUiText("НАСТРОЙКИ НАСТАВНИКОВ"))
                Text(localizedUiText("Настрой характер и подачу каждого AI-наставника. Значения отправляются вместе с сообщениями."), color = Muted, fontSize = 11.sp, lineHeight = 15.sp)
                val mentorControls = listOf(
                    Triple("barrett", "Barrett", listOf("directness" to "Прямота", "humor" to "Юмор", "detail" to "Детальность", "strictness" to "Строгость")),
                    Triple("chico", "Chico", listOf("sociability" to "Общительность", "humor" to "Юмор", "creativity" to "Креативность", "detail" to "Детальность")),
                    Triple("sean", "Sean", listOf("poise" to "Сдержанность", "humor" to "Юмор", "styleFocus" to "Фокус на стиле", "detail" to "Детальность"))
                )
                mentorControls.forEach { (id, name, controls) ->
                    HorizontalDivider(color = Line.copy(alpha = 0.6f))
                    Text(name, color = Orange, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                    controls.forEach { (key, label) ->
                        val value = AscendStore.mentorSettingsFor(snapshot.mentorSettingsJson, id).optInt(key)
                        MentorSettingSlider(id, key, label, value) { next ->
                            onSetMentorSetting(id, key, next)
                        }
                    }
                }
            }
        }
        item {
            Panel {
                SectionLabel(localizedUiText("КОНФИДЕНЦИАЛЬНОСТЬ"))
                ToggleSetting(localizedUiText("Размывать фото в интерфейсе"), "Скрывать фотографии в экране прогресса", snapshot.blurPhotos) { onToggle("blurPhotos", it) }
                ToggleSetting(localizedUiText("Общая память наставников"), "Разрешить использовать сводку предыдущих разговоров", snapshot.sharedMemory) { onToggle("sharedMemory", it) }
                ToggleSetting(localizedUiText("Резервный AI-провайдер"), "Разрешить Cloudflare fallback для текстовых запросов", snapshot.cloudflareFallback) { onToggle("cloudflareFallback", it) }
                Text(localizedUiText("Текстовые запросы и изображения передаются серверу ASCEND и AI-провайдерам для получения ответа. Локальные данные плана и прогресса хранятся на устройстве."), color = Muted, fontSize = 10.sp, lineHeight = 15.sp)
            }
        }
        item {
            Panel {
                SectionLabel(localizedUiText("РЕЗЕРВНАЯ КОПИЯ"))
                Text(localizedUiText("Экспортируй локальные данные, чтобы сохранить прогресс и историю."), color = Muted, fontSize = 11.sp)
                Spacer(Modifier.height(8.dp))
                AccentButton(localizedUiText("Экспортировать резервную копию"), onExport, Modifier.fillMaxWidth())
                Spacer(Modifier.height(7.dp))
                OutlineAction(localizedUiText("Импортировать резервную копию"), onImport, Modifier.fillMaxWidth())
            }
        }
        item {
            Panel {
                SectionLabel(localizedUiText("ОПАСНАЯ ЗОНА"))
                Text(localizedUiText("Полное удаление данных приложения с этого устройства."), color = Muted, fontSize = 11.sp)
                Spacer(Modifier.height(8.dp))
                OutlinedButton(onClick = { confirmErase = true }, modifier = Modifier.fillMaxWidth(), border = BorderStroke(1.dp, Color(0xFFB91C1C))) {
                    Icon(Icons.Filled.DeleteForever, null, tint = Color(0xFFF87171))
                    Spacer(Modifier.width(7.dp))
                    Text(localizedUiText("Удалить все данные"), color = Color(0xFFF87171))
                }
            }
        }
    }
}

@Composable
private fun ToggleSetting(title: String, subtitle: String, checked: Boolean, onCheckedChange: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(localizedUiText(title), color = Paper, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            Text(localizedUiText(subtitle), color = Muted, fontSize = 10.sp, lineHeight = 14.sp)
        }
        Switch(checked = checked, onCheckedChange = onCheckedChange)
    }
}
