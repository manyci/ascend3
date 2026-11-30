package com.manyci.ascend

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.json.JSONObject
import coil.compose.AsyncImage
import kotlinx.coroutines.delay
import java.util.Locale

internal val Ink = Color(0xFF070709)
internal val SurfaceOne = Color(0xFF111114)
internal val SurfaceTwo = Color(0xFF18181C)
internal val Line = Color(0xFF29292F)
internal val Paper = Color(0xFFF5F5F7)
internal val Muted = Color(0xFF8B8B93)
internal val Orange = Color(0xFFFF6B1A)
internal val Green = Color(0xFF22C55E)
internal val Blue = Color(0xFF38BDF8)
internal val Purple = Color(0xFFA78BFA)
internal const val SITE_ASSET = "https://ascend3-five.vercel.app/assets"

@Composable
internal fun AscendTheme(light: Boolean = false, content: @Composable () -> Unit) {
    val scheme = if (light) lightColorScheme(
        primary = Color(0xFFC2410C), onPrimary = Color.White,
        background = Color(0xFFF4F4F1), onBackground = Color(0xFF111113),
        surface = Color.White, onSurface = Color(0xFF111113),
        surfaceVariant = Color(0xFFE9E9E4), onSurfaceVariant = Color(0xFF57575E)
    ) else darkColorScheme(
        primary = Orange, onPrimary = Ink, background = Ink, onBackground = Paper,
        surface = SurfaceOne, onSurface = Paper, surfaceVariant = SurfaceTwo, onSurfaceVariant = Muted
    )
    MaterialTheme(colorScheme = scheme, content = content)
}

@Composable
internal fun AscendScaffold(
    selectedTab: String,
    onSelectTab: (String) -> Unit,
    notice: String?,
    onNoticeDismiss: () -> Unit,
    content: @Composable () -> Unit
) {
    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        contentWindowInsets = WindowInsets(0, 0, 0, 0),
        bottomBar = {
            NavigationBar(containerColor = MaterialTheme.colorScheme.surface, tonalElevation = 0.dp) {
                val tabs = listOf(
                    Triple("home", "Главная", Icons.Filled.Home),
                    Triple("guides", "Гайды", Icons.Filled.MenuBook),
                    Triple("chat", "Чат", Icons.Filled.ChatBubble),
                    Triple("progress", "Прогресс", Icons.Filled.Insights),
                    Triple("profile", "Профиль", Icons.Filled.Person)
                )
                tabs.forEach { (id, label, icon) ->
                    NavigationBarItem(
                        selected = selectedTab == id,
                        onClick = { onSelectTab(id) },
                        icon = { Icon(icon, contentDescription = label) },
                        label = { Text(label, fontSize = 10.sp, maxLines = 1) },
                        alwaysShowLabel = true
                    )
                }
            }
        }
    ) { padding ->
        Column(Modifier.fillMaxSize().padding(padding)) {
            if (!notice.isNullOrBlank()) {
                Row(
                    Modifier.fillMaxWidth().background(Orange.copy(alpha = 0.13f))
                        .clickable { onNoticeDismiss() }.padding(horizontal = 16.dp, vertical = 9.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(notice, color = MaterialTheme.colorScheme.onBackground, fontSize = 12.sp, modifier = Modifier.weight(1f))
                    Icon(Icons.Filled.Close, "Закрыть", tint = Muted, modifier = Modifier.size(16.dp))
                }
            }
            Box(Modifier.weight(1f).fillMaxWidth()) { content() }
        }
    }
}

@Composable
internal fun ScreenTitle(title: String, subtitle: String? = null, trailing: @Composable (() -> Unit)? = null) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(title, color = MaterialTheme.colorScheme.onBackground, fontSize = 28.sp, fontWeight = FontWeight.Bold, lineHeight = 32.sp)
            if (!subtitle.isNullOrBlank()) {
                Spacer(Modifier.height(3.dp))
                Text(subtitle, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, lineHeight = 17.sp)
            }
        }
        trailing?.invoke()
    }
}

@Composable
internal fun Panel(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(18.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.onSurface.copy(alpha = 0.06f))
    ) { Column(Modifier.padding(16.dp), content = content) }
}

@Composable
internal fun AccentButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true) {
    Button(
        onClick = onClick, modifier = modifier, enabled = enabled,
        shape = RoundedCornerShape(14.dp),
        colors = ButtonDefaults.buttonColors(containerColor = Orange, contentColor = Ink, disabledContainerColor = Orange.copy(alpha = 0.35f))
    ) { Text(text, fontWeight = FontWeight.Bold, fontSize = 13.sp) }
}

@Composable
internal fun OutlineAction(text: String, onClick: () -> Unit, modifier: Modifier = Modifier) {
    OutlinedButton(onClick = onClick, modifier = modifier, shape = RoundedCornerShape(14.dp), border = BorderStroke(1.dp, Line)) {
        Text(text, fontSize = 12.sp, color = MaterialTheme.colorScheme.onBackground)
    }
}

@Composable
internal fun SectionLabel(text: String) {
    Text(text.uppercase(Locale.getDefault()), color = Orange, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.2.sp)
}

@Composable
internal fun EmptyScreen(message: String, onBack: () -> Unit) {
    Column(Modifier.fillMaxSize().padding(24.dp), verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
        Text(message, color = Paper, fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
        Spacer(Modifier.height(14.dp))
        OutlineAction("Назад", onBack)
    }
}

private data class LevelProgress(val level: Int, val into: Int, val need: Int, val percent: Int)
private fun levelProgress(xp: Int): LevelProgress {
    fun required(level: Int): Double {
        val n = level - 1
        return 100.0 * n + 12.5 * n * (n - 1)
    }
    var level = 1
    while (required(level + 1) <= xp && level < 500) level++
    val base = required(level).toInt()
    val next = required(level + 1).toInt()
    val need = (next - base).coerceAtLeast(1)
    val into = (xp - base).coerceAtLeast(0)
    return LevelProgress(level, into, need, ((into.toDouble() / need) * 100).toInt().coerceIn(0, 100))
}

@Composable
internal fun HomeScreen(
    snapshot: AppSnapshot,
    onOpenGuide: (String) -> Unit,
    onOpenPlan: () -> Unit,
    onOpenTasks: () -> Unit,
    onToggleTask: (DailyTask) -> Unit
) {
    val hour = java.util.Calendar.getInstance().get(java.util.Calendar.HOUR_OF_DAY)
    val greeting = when {
        hour < 5 -> "Доброй ночи"
        hour < 12 -> "Доброе утро"
        hour < 18 -> "Добрый день"
        else -> "Добрый вечер"
    }
    val level = levelProgress(snapshot.xp)
    val plan = try { JSONObject(snapshot.planJson).takeIf { it.length() > 0 } } catch (_: Exception) { null }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item {
            Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp)).background(Color(0xFF19191D))) {
                AsyncImage(
                    model = SITE_ASSET + "/avatars/barrett-portrait.png",
                    contentDescription = null,
                    modifier = Modifier.fillMaxWidth(0.62f).height(190.dp).align(Alignment.CenterEnd),
                    contentScale = ContentScale.Crop
                )
                Box(Modifier.fillMaxWidth().height(190.dp).background(Color.Black.copy(alpha = 0.34f)))
                Column(Modifier.fillMaxWidth().padding(18.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("ASCEND", color = Paper, fontSize = 14.sp, fontWeight = FontWeight.Black, letterSpacing = 3.sp, modifier = Modifier.weight(1f))
                        Icon(Icons.Filled.Settings, "Настройки", tint = Orange, modifier = Modifier.size(19.dp))
                    }
                    Spacer(Modifier.height(50.dp))
                    Text(greeting + ",", color = Paper.copy(alpha = 0.9f), fontSize = 14.sp)
                    Text(snapshot.nickname + ".", color = Paper, fontSize = 28.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text("СТАНЬ ЛУЧШЕЙ ВЕРСИЕЙ СЕБЯ.", color = Paper.copy(alpha = 0.68f), fontSize = 9.sp, letterSpacing = 1.1.sp)
                }
            }
        }
        item {
            Panel {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("УРОВЕНЬ " + level.level, color = Orange, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
                        Text(snapshot.xp.toString() + " XP", color = Paper, fontSize = 27.sp, fontWeight = FontWeight.Bold)
                        Text(level.into.toString() + " / " + level.need + " XP до следующего уровня", color = Muted, fontSize = 11.sp)
                    }
                    Column(horizontalAlignment = Alignment.End) {
                        Text("СЕРИЯ", color = Muted, fontSize = 9.sp, letterSpacing = 1.sp)
                        Text("🔥 " + snapshot.streak, color = Paper, fontSize = 24.sp, fontWeight = FontWeight.Bold)
                        Text("Лучшая: " + snapshot.bestStreak, color = Muted, fontSize = 10.sp)
                    }
                }
                Spacer(Modifier.height(12.dp))
                Box(Modifier.fillMaxWidth().height(8.dp).clip(CircleShape).background(Line)) {
                    Box(Modifier.fillMaxWidth(level.percent / 100f).height(8.dp).clip(CircleShape).background(Orange))
                }
            }
        }
        item {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    SectionLabel("На сегодня")
                    Text("Твой ежедневный фокус", color = Paper, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
                }
                Text(snapshot.completedToday.toString() + " / " + snapshot.totalToday, color = Orange, fontSize = 13.sp, fontWeight = FontWeight.Bold)
            }
        }
        if (plan != null) {
            item {
                Panel(Modifier.clickable { onOpenPlan() }) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        SectionLabel("30-дневная программа")
                        Spacer(Modifier.weight(1f))
                        Text("Открыть", color = Orange, fontSize = 11.sp)
                    }
                    Spacer(Modifier.height(7.dp))
                    Text(plan.optString("title", "Твой персональный план"), color = Paper, fontSize = 17.sp, fontWeight = FontWeight.Bold)
                    Text(plan.optString("description", "Персональная программа от AI-наставников"), color = Muted, fontSize = 11.sp, maxLines = 2)
                }
            }
        }
        items(snapshot.dailyTasks, key = { it.id }) { task ->
            Surface(
                Modifier.fillMaxWidth().clickable { if (task.isGuide && task.guideId != null) onOpenGuide(task.guideId) else onToggleTask(task) },
                shape = RoundedCornerShape(15.dp), color = MaterialTheme.colorScheme.surface, border = BorderStroke(1.dp, Line)
            ) {
                Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(25.dp).clip(CircleShape).background(if (task.done) Green else SurfaceTwo), contentAlignment = Alignment.Center) {
                        if (task.done) Icon(Icons.Filled.Check, null, tint = Ink, modifier = Modifier.size(16.dp))
                        else Text(if (task.isGuide) "G" else "○", color = Orange, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    }
                    Spacer(Modifier.width(11.dp))
                    Column(Modifier.weight(1f)) {
                        Text(task.title, color = if (task.done) Muted else Paper, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        Text(if (task.isGuide) "ГАЙД · ИЗУЧИТЬ" else task.category.uppercase(Locale.getDefault()) + " · +" + task.xp + " XP", color = Muted, fontSize = 9.sp)
                    }
                    Icon(Icons.Filled.ChevronRight, null, tint = Muted, modifier = Modifier.size(18.dp))
                }
            }
        }
        item { OutlineAction("Все гайды и практики", onOpenTasks, Modifier.fillMaxWidth()) }
        item {
            Panel {
                SectionLabel("ASCEND METHOD")
                Text("Тренируйся. Ухаживай. Стиль. Расти.", color = Paper, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
                Text("Маленькие действия каждый день складываются в устойчивый прогресс.", color = Muted, fontSize = 12.sp)
                Spacer(Modifier.height(10.dp))
                AccentButton("Открыть персональный план", onOpenPlan, Modifier.fillMaxWidth())
            }
        }
    }
}

@Composable
internal fun GuidesScreen(
    catalog: GuideCatalog,
    favorites: Set<String>,
    studied: Set<String>,
    onOpenGuide: (String) -> Unit,
    onToggleFavorite: (String) -> Unit
) {
    var query by rememberSaveable { mutableStateOf("") }
    var category by rememberSaveable { mutableStateOf("all") }
    var favoriteOnly by rememberSaveable { mutableStateOf(false) }
    val filtered = catalog.guides.filter { guide ->
        (category == "all" || guide.category == category) &&
            (!favoriteOnly || guide.id in favorites) &&
            (query.isBlank() || (guide.title + " " + guide.description + " " + guide.category).contains(query, ignoreCase = true))
    }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(11.dp)) {
        item {
            ScreenTitle("Гайды", "Проверенные рекомендации и пошаговые практики")
            Spacer(Modifier.height(12.dp))
            OutlinedTextField(
                value = query, onValueChange = { query = it }, modifier = Modifier.fillMaxWidth(),
                singleLine = true, leadingIcon = { Icon(Icons.Filled.Search, null) },
                placeholder = { Text("Поиск по гайдам") }, shape = RoundedCornerShape(14.dp)
            )
        }
        item {
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                FilterChip(selected = category == "all", onClick = { category = "all" }, label = { Text("Все") })
                catalog.categories.forEach { c ->
                    FilterChip(selected = category == c.id, onClick = { category = c.id }, label = { Text(c.label) })
                }
                FilterChip(selected = favoriteOnly, onClick = { favoriteOnly = !favoriteOnly }, label = { Text("Избранное") })
            }
        }
        item { Text(filtered.size.toString() + " гайдов", color = Muted, fontSize = 11.sp) }
        if (filtered.isEmpty()) item {
            Panel { Text("Ничего не найдено", color = Paper, fontWeight = FontWeight.SemiBold); Text("Измени поиск или фильтр.", color = Muted, fontSize = 12.sp) }
        }
        items(filtered, key = { it.id }) { guide ->
            Surface(Modifier.fillMaxWidth().clickable { onOpenGuide(guide.id) }, shape = RoundedCornerShape(18.dp), color = MaterialTheme.colorScheme.surface, border = BorderStroke(1.dp, Line)) {
                Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                    AsyncImage(model = SITE_ASSET + "/cats/" + guide.category + ".jpg", contentDescription = null, modifier = Modifier.size(82.dp).clip(RoundedCornerShape(12.dp)), contentScale = ContentScale.Crop)
                    Spacer(Modifier.width(11.dp))
                    Column(Modifier.weight(1f)) {
                        Text(guide.category.uppercase(Locale.getDefault()), color = Orange, fontSize = 9.sp, fontWeight = FontWeight.Bold)
                        Text(guide.title, color = Paper, fontSize = 14.sp, fontWeight = FontWeight.Bold, maxLines = 2, overflow = TextOverflow.Ellipsis)
                        Text(guide.description, color = Muted, fontSize = 10.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                        Text(if (studied.contains(guide.id)) "ИЗУЧЕНО · " + guide.evidence else guide.evidence, color = if (studied.contains(guide.id)) Green else Muted, fontSize = 9.sp)
                    }
                    IconButton(onClick = { onToggleFavorite(guide.id) }) {
                        Icon(if (favorites.contains(guide.id)) Icons.Filled.Favorite else Icons.Filled.FavoriteBorder, null, tint = if (favorites.contains(guide.id)) Orange else Muted)
                    }
                }
            }
        }
    }
}

@Composable
internal fun GuideDetailScreen(
    guide: Guide,
    isFavorite: Boolean,
    isStudied: Boolean,
    onBack: () -> Unit,
    onPractice: () -> Unit,
    onFavorite: () -> Unit,
    onStudy: () -> Unit
) {
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item {
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Назад", tint = Paper) }
                Column(Modifier.weight(1f)) {
                    Text("ГАЙД", color = Orange, fontSize = 9.sp, fontWeight = FontWeight.Bold)
                    Text(guide.category.uppercase(Locale.getDefault()), color = Muted, fontSize = 10.sp)
                }
                IconButton(onClick = onFavorite) { Icon(if (isFavorite) Icons.Filled.Favorite else Icons.Filled.FavoriteBorder, null, tint = if (isFavorite) Orange else Muted) }
            }
            AsyncImage(model = SITE_ASSET + "/cats/" + guide.category + ".jpg", contentDescription = null, modifier = Modifier.fillMaxWidth().height(185.dp).clip(RoundedCornerShape(22.dp)), contentScale = ContentScale.Crop)
            Spacer(Modifier.height(10.dp))
            Text(guide.title, color = Paper, fontSize = 27.sp, fontWeight = FontWeight.Bold)
            Text(guide.description, color = Muted, fontSize = 13.sp)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(guide.evidence, color = Orange, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                Text("ЭФФЕКТИВНОСТЬ " + guide.effectiveness + "/5", color = Muted, fontSize = 10.sp)
                if (isStudied) Text("ИЗУЧЕНО", color = Green, fontSize = 10.sp)
            }
        }
        item { GuideInfoCard("Что улучшает", guide.improves) }
        item { GuideInfoCard("Как это работает", guide.mechanism) }
        item {
            Panel {
                SectionLabel("ПОШАГОВО")
                guide.steps.forEachIndexed { index, step ->
                    Row(Modifier.padding(vertical = 8.dp), verticalAlignment = Alignment.Top) {
                        Text((index + 1).toString(), color = Orange, fontWeight = FontWeight.Bold)
                        Spacer(Modifier.width(10.dp))
                        Text(step, color = Paper, fontSize = 13.sp, lineHeight = 19.sp)
                    }
                }
            }
        }
        item { GuideInfoCard("Частота", guide.frequency) }
        item { GuideInfoCard("Когда ждать результат", guide.timeline) }
        item { GuideInfoCard("Риски и ограничения", guide.risks, true) }
        item {
            AccentButton("Начать пошаговую практику", onPractice, Modifier.fillMaxWidth())
            Spacer(Modifier.height(6.dp))
            OutlineAction(if (isStudied) "Изучено" else "Отметить как изученное", onStudy, Modifier.fillMaxWidth())
        }
    }
}

@Composable
private fun GuideInfoCard(title: String, body: String, warning: Boolean = false) {
    Panel {
        Text(title, color = if (warning) Color(0xFFF87171) else Orange, fontSize = 13.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(6.dp))
        Text(body.ifBlank { "Информация пока не добавлена." }, color = Paper, fontSize = 12.sp, lineHeight = 18.sp)
    }
}

@Composable
internal fun PracticeScreen(guide: Guide, onBack: () -> Unit, onFinish: () -> Unit) {
    var step by rememberSaveable(guide.id) { mutableIntStateOf(0) }
    var seconds by rememberSaveable(guide.id) { mutableIntStateOf(60) }
    var running by rememberSaveable(guide.id) { mutableStateOf(false) }
    var completed by rememberSaveable(guide.id) { mutableStateOf(false) }
    LaunchedEffect(running, seconds) {
        if (running && seconds > 0) { delay(1000); seconds -= 1 }
        else if (running && seconds <= 0) running = false
    }
    val steps = guide.steps
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Назад", tint = Paper) }
            Column(Modifier.weight(1f)) {
                Text("ASCEND PRACTICE", color = Orange, fontSize = 9.sp, fontWeight = FontWeight.Bold)
                Text(guide.title, color = Paper, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
            }
        }
        Panel {
            SectionLabel("ШАГ " + (step + 1) + " ИЗ " + steps.size)
            Spacer(Modifier.height(12.dp))
            Text(steps.getOrNull(step).orEmpty(), color = Paper, fontSize = 20.sp, fontWeight = FontWeight.SemiBold, lineHeight = 27.sp)
            Spacer(Modifier.height(12.dp))
            Text("Выполняй движение плавно и без боли. Остановись, если появляется дискомфорт.", color = Muted, fontSize = 12.sp)
        }
        Spacer(Modifier.height(12.dp))
        Panel {
            SectionLabel("ТАЙМЕР ШАГА")
            Text(String.format(Locale.US, "%02d:%02d", seconds / 60, seconds % 60), color = Paper, fontSize = 44.sp, fontWeight = FontWeight.Bold)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                AccentButton(if (running) "Пауза" else "Старт", { running = !running }, Modifier.weight(1f))
                OutlineAction("Сбросить", { running = false; seconds = 60 }, Modifier.weight(1f))
            }
        }
        Spacer(Modifier.height(12.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlineAction("Назад", { if (step > 0) { step--; seconds = 60; running = false } }, Modifier.weight(1f))
            AccentButton(if (step == steps.lastIndex) "Завершить" else "Следующий шаг", {
                running = false
                if (step == steps.lastIndex) completed = true else { step++; seconds = 60 }
            }, Modifier.weight(1f))
        }
        if (completed) {
            Spacer(Modifier.height(12.dp))
            Panel {
                Text("Практика завершена", color = Green, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                AccentButton("Готово", onFinish, Modifier.fillMaxWidth())
            }
        }
    }
}
