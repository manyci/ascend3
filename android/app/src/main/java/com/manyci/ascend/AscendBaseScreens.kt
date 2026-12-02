package com.manyci.ascend

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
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
import androidx.compose.animation.Crossfade
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.platform.LocalContext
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
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import com.caverock.androidsvg.SVG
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
                        icon = { Icon(icon, contentDescription = localizedUiText(label)) },
                        label = { Text(localizedUiText(label), fontSize = 10.sp, maxLines = 1) },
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
                    Text(localizedUiText(notice), color = MaterialTheme.colorScheme.onBackground, fontSize = 12.sp, modifier = Modifier.weight(1f))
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
            Text(localizedUiText(title), color = MaterialTheme.colorScheme.onBackground, fontSize = 28.sp, fontWeight = FontWeight.Bold, lineHeight = 32.sp)
            if (!subtitle.isNullOrBlank()) {
                Spacer(Modifier.height(3.dp))
                Text(localizedUiText(subtitle), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, lineHeight = 17.sp)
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
    ) { Text(localizedUiText(text), fontWeight = FontWeight.Bold, fontSize = 13.sp) }
}

@Composable
internal fun OutlineAction(text: String, onClick: () -> Unit, modifier: Modifier = Modifier) {
    OutlinedButton(onClick = onClick, modifier = modifier, shape = RoundedCornerShape(14.dp), border = BorderStroke(1.dp, Line)) {
        Text(localizedUiText(text), fontSize = 12.sp, color = MaterialTheme.colorScheme.onBackground)
    }
}

@Composable
internal fun SectionLabel(text: String) {
    Text(localizedUiText(text).uppercase(Locale.getDefault()), color = Orange, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.2.sp)
}

@Composable
internal fun EmptyScreen(message: String, onBack: () -> Unit) {
    Column(Modifier.fillMaxSize().padding(24.dp), verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
        Text(localizedUiText(message), color = Paper, fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
        Spacer(Modifier.height(14.dp))
        OutlineAction(localizedUiText("Назад"), onBack)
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

internal data class ProgressionDisplay(
    val level: Int,
    val primaryLabel: String,
    val subLabel: String,
    val into: Int,
    val need: Int,
    val percent: Int,
    val nextLabel: String,
    val looksmaxxing: Boolean
)

internal fun progressionDisplay(xp: Int, mode: String): ProgressionDisplay {
    val safeXp = xp.coerceAtLeast(0)
    val level = levelProgress(safeXp)
    if (mode != "looksmaxxing") {
        return ProgressionDisplay(
            level = level.level,
            primaryLabel = "УРОВЕНЬ ${level.level}",
            subLabel = "до следующего уровня",
            into = level.into,
            need = level.need,
            percent = level.percent,
            nextLabel = "уровня ${level.level + 1}",
            looksmaxxing = false
        )
    }
    data class Tier(val label: String, val minLevel: Int, val maxLevel: Int?)
    val tiers = listOf(
        Tier("SUB 3", 1, 7),
        Tier("SUB 5", 8, 12),
        Tier("LTN", 13, 17),
        Tier("MTN", 18, 22),
        Tier("HTN", 23, 27),
        Tier("CHADLITE", 28, 32),
        Tier("CHAD", 33, null)
    )
    fun xpAt(targetLevel: Int): Int {
        val n = targetLevel - 1
        return (100.0 * n + 12.5 * n * (n - 1)).toInt()
    }
    val tierIndex = tiers.indexOfFirst { tier ->
        level.level >= tier.minLevel && (tier.maxLevel == null || level.level <= tier.maxLevel)
    }.let { if (it >= 0) it else 0 }
    val tier = tiers[tierIndex]
    val nextTier = tiers.getOrNull(tierIndex + 1)
    if (nextTier == null) {
        return ProgressionDisplay(
            level = level.level,
            primaryLabel = tier.label,
            subLabel = "УРОВЕНЬ ${level.level}",
            into = level.into,
            need = level.need,
            percent = level.percent,
            nextLabel = "уровня ${level.level + 1}",
            looksmaxxing = true
        )
    }
    val baseXp = xpAt(tier.minLevel)
    val nextXp = xpAt(nextTier.minLevel)
    val needed = (nextXp - baseXp).coerceAtLeast(1)
    val into = (safeXp - baseXp).coerceAtLeast(0)
    val percent = kotlin.math.floor(into.toDouble() / needed.toDouble() * 100.0 + 0.5).toInt().coerceIn(0, 100)
    return ProgressionDisplay(
        level = level.level,
        primaryLabel = tier.label,
        subLabel = "УРОВЕНЬ ${level.level}",
        into = into,
        need = needed,
        percent = percent,
        nextLabel = nextTier.label,
        looksmaxxing = true
    )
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
    val level = progressionDisplay(snapshot.xp, snapshot.progressionMode)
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
                    Text(localizedUiText("СТАНЬ ЛУЧШЕЙ ВЕРСИЕЙ СЕБЯ."), color = Paper.copy(alpha = 0.68f), fontSize = 9.sp, letterSpacing = 1.1.sp)
                }
            }
        }
        item {
            Panel {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(level.primaryLabel, color = Orange, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
                        if (level.looksmaxxing) Text(level.subLabel, color = Muted, fontSize = 9.sp)
                        Text(snapshot.xp.toString() + " XP", color = Paper, fontSize = 27.sp, fontWeight = FontWeight.Bold)
                        Text(level.into.toString() + " / " + level.need + " XP до " + level.nextLabel, color = Muted, fontSize = 11.sp)
                    }
                    Column(horizontalAlignment = Alignment.End) {
                        Text(localizedUiText("СЕРИЯ"), color = Muted, fontSize = 9.sp, letterSpacing = 1.sp)
                        Text("🔥 " + snapshot.streak, color = Paper, fontSize = 24.sp, fontWeight = FontWeight.Bold)
                        Text(localizedUiText("Лучшая: ") + snapshot.bestStreak, color = Muted, fontSize = 10.sp)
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
                    SectionLabel(localizedUiText("На сегодня"))
                    Text(localizedUiText("Твой ежедневный фокус"), color = Paper, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
                }
                Text(snapshot.completedToday.toString() + " / " + snapshot.totalToday, color = Orange, fontSize = 13.sp, fontWeight = FontWeight.Bold)
            }
        }
        if (plan != null) {
            item {
                Panel(Modifier.clickable { onOpenPlan() }) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        SectionLabel(localizedUiText("30-дневная программа"))
                        Spacer(Modifier.weight(1f))
                        Text(localizedUiText("Открыть"), color = Orange, fontSize = 11.sp)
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
        item { OutlineAction(localizedUiText("Все гайды и практики"), onOpenTasks, Modifier.fillMaxWidth()) }
        item {
            Panel {
                SectionLabel("ASCEND METHOD")
                Text(localizedUiText("Тренируйся. Ухаживай. Стиль. Расти."), color = Paper, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
                Text(localizedUiText("Маленькие действия каждый день складываются в устойчивый прогресс."), color = Muted, fontSize = 12.sp)
                Spacer(Modifier.height(10.dp))
                AccentButton(localizedUiText("Открыть персональный план"), onOpenPlan, Modifier.fillMaxWidth())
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
            ScreenTitle(localizedUiText("Гайды"), "Проверенные рекомендации и пошаговые практики")
            Spacer(Modifier.height(12.dp))
            OutlinedTextField(
                value = query, onValueChange = { query = it }, modifier = Modifier.fillMaxWidth(),
                singleLine = true, leadingIcon = { Icon(Icons.Filled.Search, null) },
                placeholder = { Text(localizedUiText("Поиск по гайдам")) }, shape = RoundedCornerShape(14.dp)
            )
        }
        item {
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                FilterChip(selected = category == "all", onClick = { category = "all" }, label = { Text(localizedUiText("Все")) })
                catalog.categories.forEach { c ->
                    FilterChip(selected = category == c.id, onClick = { category = c.id }, label = { Text(c.label) })
                }
                FilterChip(selected = favoriteOnly, onClick = { favoriteOnly = !favoriteOnly }, label = { Text(localizedUiText("Избранное")) })
            }
        }
        item { Text(filtered.size.toString() + " гайдов", color = Muted, fontSize = 11.sp) }
        if (filtered.isEmpty()) item {
            Panel { Text(localizedUiText("Ничего не найдено"), color = Paper, fontWeight = FontWeight.SemiBold); Text(localizedUiText("Измени поиск или фильтр."), color = Muted, fontSize = 12.sp) }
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
                    Text(localizedUiText("ГАЙД"), color = Orange, fontSize = 9.sp, fontWeight = FontWeight.Bold)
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
                Text(localizedUiText("ЭФФЕКТИВНОСТЬ ") + guide.effectiveness + "/5", color = Muted, fontSize = 10.sp)
                if (isStudied) Text(localizedUiText("ИЗУЧЕНО"), color = Green, fontSize = 10.sp)
            }
        }
        item { GuideInfoCard(localizedUiText("Что улучшает"), guide.improves) }
        item { GuideInfoCard(localizedUiText("Как это работает"), guide.mechanism) }
        item {
            Panel {
                SectionLabel(localizedUiText("ПОШАГОВО"))
                guide.steps.forEachIndexed { index, step ->
                    Row(Modifier.padding(vertical = 8.dp), verticalAlignment = Alignment.Top) {
                        Text((index + 1).toString(), color = Orange, fontWeight = FontWeight.Bold)
                        Spacer(Modifier.width(10.dp))
                        Text(step, color = Paper, fontSize = 13.sp, lineHeight = 19.sp)
                    }
                }
            }
        }
        item { GuideInfoCard(localizedUiText("Частота"), guide.frequency) }
        item { GuideInfoCard(localizedUiText("Когда ждать результат"), guide.timeline) }
        item { GuideInfoCard(localizedUiText("Риски и ограничения"), guide.risks, true) }
        item {
            AccentButton(localizedUiText("Начать пошаговую практику"), onPractice, Modifier.fillMaxWidth())
            Spacer(Modifier.height(6.dp))
            OutlineAction(if (isStudied) "Изучено" else "Отметить как изученное", onStudy, Modifier.fillMaxWidth())
        }
    }
}

@Composable
private fun GuideInfoCard(title: String, body: String, warning: Boolean = false) {
    Panel {
        Text(localizedUiText(title), color = if (warning) Color(0xFFF87171) else Orange, fontSize = 13.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(6.dp))
        Text(localizedUiText(body.ifBlank { "Информация пока не добавлена." }), color = Paper, fontSize = 12.sp, lineHeight = 18.sp)
    }
}

@Composable
private fun PracticeMotionDemo(step: PracticeStep, view: String, phase: Int) {
    val rigId = step.rigId
    if (rigId == null && step.demo in FACE_CANVAS_DEMOS) {
        FaceCanvasPracticeDemo(step.demo, phase)
        return
    }
    if (rigId == null) {
        LegacyPracticeMotionDemo(step, view, phase)
        return
    }
    val context = LocalContext.current
    val phaseCount = step.phases.size.coerceIn(1, 3)
    var visualPhase by remember(rigId) { mutableIntStateOf(0) }
    LaunchedEffect(rigId, phase, phaseCount) {
        if (phase >= 0) {
            visualPhase = phase.coerceIn(0, phaseCount - 1)
        } else {
            visualPhase = 0
            if (phaseCount > 1) {
                while (true) {
                    delay(1400)
                    visualPhase = (visualPhase + 1) % phaseCount
                }
            }
        }
    }
    // Preload every phase for this rig/view once. Keeping the current and next
    // SVGs ready avoids a blank frame while the previous phase fades away.
    val svgVariants by produceState<List<SVG?>>(emptyList(), rigId, view, phaseCount) {
        value = withContext(Dispatchers.IO) {
            (0 until phaseCount).map { index ->
                val path = "practice_demos/rig_${rigId}_${view}_${index}.svg"
                runCatching { SVG.getFromAsset(context.assets, path) }.getOrNull()
            }
        }
    }
    val variantsReady = svgVariants.size == phaseCount && svgVariants.all { it != null }
    if (!variantsReady) {
        LegacyPracticeMotionDemo(step, view, phase)
    } else {
        Crossfade(
            targetState = visualPhase,
            animationSpec = tween(durationMillis = 520),
            label = "practice-phase-transition"
        ) { currentPhase ->
            val drawable = svgVariants.getOrNull(currentPhase)
            if (drawable == null) {
                LegacyPracticeMotionDemo(step, view, phase)
            } else {
                Canvas(Modifier.fillMaxWidth().height(204.dp)) {
                    drawIntoCanvas { target ->
                        val nativeCanvas = target.nativeCanvas
                        nativeCanvas.save()
                        try {
                            drawable.renderToCanvas(nativeCanvas)
                        } finally {
                            nativeCanvas.restore()
                        }
                    }
                }
            }
        }
    }
}

private val FACE_CANVAS_DEMOS = setOf(
    "eye-tracking", "eye-relaxation", "lymphatic-massage", "under-eye-massage",
    "jawline-massage", "cheek-massage", "forehead-massage", "masseter-massage",
    "neck-curls"
)

@Composable
private fun FaceCanvasPracticeDemo(demo: String, phase: Int) {
    val transition = rememberInfiniteTransition(label = "face-canvas-demo")
    val u by transition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(animation = tween(4200), repeatMode = RepeatMode.Restart),
        label = "face-canvas-progress"
    )
    Canvas(Modifier.fillMaxWidth().height(204.dp)) {
        val scale = minOf(size.width / 440f, size.height / 260f)
        val ox = (size.width - 440f * scale) / 2f
        val oy = (size.height - 260f * scale) / 2f
        fun pt(x: Float, y: Float) = Offset(ox + x * scale, oy + y * scale)
        fun line(x1: Float, y1: Float, x2: Float, y2: Float, color: Color, width: Float = 2f) {
            drawLine(color, pt(x1, y1), pt(x2, y2), width * scale)
        }
        fun circle(x: Float, y: Float, radius: Float, color: Color, outline: Color? = null, width: Float = 1.5f) {
            drawCircle(color, radius * scale, pt(x, y))
            if (outline != null) drawCircle(outline, radius * scale, pt(x, y), style = Stroke(width * scale))
        }
        fun curve(x1: Float, y1: Float, cx: Float, cy: Float, x2: Float, y2: Float, color: Color, width: Float = 2f) {
            val a = pt(x1, y1)
            val b = pt(cx, cy)
            val d = pt(x2, y2)
            val shape = Path().apply {
                moveTo(a.x, a.y)
                quadraticTo(b.x, b.y, d.x, d.y)
            }
            drawPath(shape, color, style = Stroke(width * scale))
        }
        fun arrow(x1: Float, y1: Float, cx: Float, cy: Float, x2: Float, y2: Float, color: Color, width: Float = 2.3f) {
            curve(x1, y1, cx, cy, x2, y2, color, width)
            val ex = x2 - cx
            val ey = y2 - cy
            val angle = kotlin.math.atan2(ey, ex)
            val head = 7f
            line(x2, y2, x2 - head * kotlin.math.cos(angle - 0.48f), y2 - head * kotlin.math.sin(angle - 0.48f), color, width)
            line(x2, y2, x2 - head * kotlin.math.cos(angle + 0.48f), y2 - head * kotlin.math.sin(angle + 0.48f), color, width)
        }
        fun finger(x: Float, y: Float, alpha: Float = 0.9f) {
            circle(x, y, 7f, Color(0x66FF8C4A).copy(alpha = alpha * 0.45f), Color(0xFFFFB184).copy(alpha = alpha), 1.6f)
            line(x - 3f, y - 1f, x + 3f, y + 1f, Color(0xFFFFE6D6).copy(alpha = alpha), 1.2f)
        }
        fun path(block: (Path) -> Unit, color: Color, fill: Boolean = false, width: Float = 1.6f) {
            val shape = Path()
            block(shape)
            drawPath(shape, color, style = if (fill) androidx.compose.ui.graphics.drawscope.Fill else Stroke(width * scale))
        }
        fun drawFrontBust(jawGlow: Float = 0f, cheekGlow: Float = 0f, browGlow: Float = 0f, neckGlow: Float = 0f) {
            val torso = Path().apply {
                val a = pt(116f, 242f); moveTo(a.x, a.y)
                val b = pt(124f, 194f); val d = pt(151f, 170f); val e = pt(188f, 186f); cubicTo(b.x,b.y,d.x,d.y,e.x,e.y)
                val f = pt(196f, 156f); lineTo(f.x,f.y)
                val g = pt(244f, 156f); lineTo(g.x,g.y)
                val h = pt(252f, 186f); val j = pt(289f, 170f); val k = pt(316f, 194f); cubicTo(h.x,h.y,j.x,j.y,k.x,k.y)
                val l = pt(324f, 242f); lineTo(l.x,l.y); close()
            }
            drawPath(torso, Color(0xFF28242E))
            drawPath(torso, Color(0x995F5965), style = Stroke(1.7f * scale))
            curve(162f, 204f, 194f, 211f, 214f, 199f, Color(0x667F7783), 1.2f)
            curve(278f, 204f, 246f, 211f, 226f, 199f, Color(0x667F7783), 1.2f)

            val neck = Path().apply {
                val a=pt(195f,151f); moveTo(a.x,a.y)
                val b=pt(198f,177f); val d=pt(192f,194f); quadraticTo(b.x,b.y,d.x,d.y)
                val e=pt(248f,194f); lineTo(e.x,e.y)
                val f=pt(242f,177f); val g=pt(245f,151f); quadraticTo(f.x,f.y,g.x,g.y); close()
            }
            drawPath(neck, Color(0xFF312A34))
            drawPath(neck, Color(0xAA8B808D), style = Stroke(1.35f * scale))
            curve(198f, 157f, 203f, 177f, 216f, 196f, if (neckGlow > 0f) Orange.copy(alpha = 0.35f + neckGlow * 0.5f) else Color(0x557A7380), 1.8f)
            curve(242f, 157f, 237f, 177f, 224f, 196f, if (neckGlow > 0f) Orange.copy(alpha = 0.35f + neckGlow * 0.5f) else Color(0x557A7380), 1.8f)

            if (neckGlow > 0f) circle(220f, 183f, 25f, Orange.copy(alpha = 0.05f + neckGlow * 0.10f))
            if (jawGlow > 0f) {
                circle(220f, 163f, 28f, Orange.copy(alpha = 0.08f * jawGlow))
                curve(183f, 143f, 202f, 167f, 220f, 168f, Orange.copy(alpha = 0.30f + 0.48f * jawGlow), 2.6f)
                curve(257f, 143f, 238f, 167f, 220f, 168f, Orange.copy(alpha = 0.30f + 0.48f * jawGlow), 2.6f)
            }
            if (cheekGlow > 0f) {
                circle(194f, 126f, 22f, Orange.copy(alpha = 0.10f * cheekGlow))
                circle(246f, 126f, 22f, Orange.copy(alpha = 0.10f * cheekGlow))
            }
            if (browGlow > 0f) {
                curve(184f, 87f, 198f, 76f, 211f, 84f, Orange.copy(alpha = 0.35f + 0.45f * browGlow), 2.2f)
                curve(229f, 84f, 242f, 76f, 256f, 87f, Orange.copy(alpha = 0.35f + 0.45f * browGlow), 2.2f)
            }

            // Ears, sculpted cranial outline and jaw taper.
            circle(174f, 111f, 9f, Color(0xFF332E38), Color(0xAAE9E3EA), 1.25f)
            circle(266f, 111f, 9f, Color(0xFF332E38), Color(0xAAE9E3EA), 1.25f)
            val face = Path().apply {
                var a=pt(220f,48f); moveTo(a.x,a.y)
                var b=pt(254f,48f); var d=pt(265f,75f); var e=pt(265f,105f); cubicTo(b.x,b.y,d.x,d.y,e.x,e.y)
                b=pt(265f,126f); d=pt(257f,145f); e=pt(245f,158f); cubicTo(b.x,b.y,d.x,d.y,e.x,e.y)
                b=pt(235f,168f); d=pt(225f,171f); e=pt(220f,171f); cubicTo(b.x,b.y,d.x,d.y,e.x,e.y)
                b=pt(215f,171f); d=pt(205f,168f); e=pt(195f,158f); cubicTo(b.x,b.y,d.x,d.y,e.x,e.y)
                b=pt(183f,145f); d=pt(175f,126f); e=pt(175f,105f); cubicTo(b.x,b.y,d.x,d.y,e.x,e.y)
                b=pt(175f,75f); d=pt(186f,48f); e=pt(220f,48f); cubicTo(b.x,b.y,d.x,d.y,e.x,e.y); close()
            }
            drawPath(face, Color(0xFF39313B))
            drawPath(face, Color(0xFFE9E3EA), style = Stroke(1.65f * scale))
            val hair = Path().apply {
                var a=pt(176f,101f); moveTo(a.x,a.y)
                var b=pt(170f,57f); var d=pt(194f,34f); var e=pt(220f,35f); cubicTo(b.x,b.y,d.x,d.y,e.x,e.y)
                b=pt(252f,33f); d=pt(271f,55f); e=pt(264f,101f); cubicTo(b.x,b.y,d.x,d.y,e.x,e.y)
                b=pt(249f,80f); d=pt(238f,78f); e=pt(225f,83f); cubicTo(b.x,b.y,d.x,d.y,e.x,e.y)
                b=pt(207f,78f); d=pt(191f,79f); e=pt(176f,101f); cubicTo(b.x,b.y,d.x,d.y,e.x,e.y); close()
            }
            drawPath(hair, Color(0xFF1E1A27))
            drawPath(hair, Color(0x887D718A), style = Stroke(1.1f * scale))
            curve(183f, 93f, 198f, 82f, 212f, 91f, Paper.copy(alpha = 0.85f), 2.1f)
            curve(228f, 91f, 242f, 82f, 257f, 93f, Paper.copy(alpha = 0.85f), 2.1f)
            // Eye sockets and natural almond-shaped eyes.
            for (ex in listOf(199f, 241f)) {
                val eye=Path().apply {
                    var a=pt(ex-17f,108f); moveTo(a.x,a.y)
                    var b=pt(ex,99f); var d=pt(ex+17f,108f); quadraticTo(b.x,b.y,d.x,d.y)
                    b=pt(ex,117f); quadraticTo(b.x,b.y,pt(ex-17f,108f).x,pt(ex-17f,108f).y); close()
                }
                drawPath(eye, Color(0xFF211E29))
                drawPath(eye, Color(0xFFD8D5E1), style = Stroke(1.3f * scale))
                circle(ex, 108f, 4f, Color(0xFF6D5CAE))
                circle(ex, 108f, 1.8f, Ink)
            }
            curve(220f, 108f, 215f, 130f, 220f, 137f, Color(0x779E96A3), 1.2f)
            curve(214f, 141f, 220f, 145f, 226f, 141f, Color(0x779E96A3), 1.2f)
            curve(211f, 151f, 220f, 155f, 229f, 151f, Color(0x88E2D9DF), 1.4f)
        }
        fun drawProfileFace(cx: Float, cy: Float, jawGlow: Float = 0f, pitch: Float = 0f) {
            val torso=Path().apply {
                var a=pt(cx-82f,244f); moveTo(a.x,a.y)
                var b=pt(cx-73f,194f); var d=pt(cx-43f,173f); var e=pt(cx+22f,184f); cubicTo(b.x,b.y,d.x,d.y,e.x,e.y)
                lineTo(pt(cx+47f,244f).x,pt(cx+47f,244f).y); close()
            }
            drawPath(torso, Color(0xFF29252F))
            drawPath(torso, Color(0x997D7480), style = Stroke(1.55f * scale))
            val neck=Path().apply {
                var a=pt(cx-10f,155f); moveTo(a.x,a.y)
                lineTo(pt(cx-17f,190f).x,pt(cx-17f,190f).y)
                lineTo(pt(cx+28f,194f).x,pt(cx+28f,194f).y)
                lineTo(pt(cx+17f,146f).x,pt(cx+17f,146f).y); close()
            }
            drawPath(neck, Color(0xFF302A35))
            drawPath(neck, Color(0x99877E8B), style = Stroke(1.25f * scale))
            val headShift = pitch * 7f
            val face=Path().apply {
                var a=pt(cx-34f,126f+headShift); moveTo(a.x,a.y)
                var b=pt(cx-48f,93f+headShift); var d=pt(cx-40f,49f+headShift); var e=pt(cx-2f,43f+headShift); cubicTo(b.x,b.y,d.x,d.y,e.x,e.y)
                b=pt(cx+20f,50f+headShift); d=pt(cx+27f,72f+headShift); e=pt(cx+27f,86f+headShift); cubicTo(b.x,b.y,d.x,d.y,e.x,e.y)
                lineTo(pt(cx+42f,101f+headShift).x,pt(cx+42f,101f+headShift).y)
                lineTo(pt(cx+28f,108f+headShift).x,pt(cx+28f,108f+headShift).y)
                lineTo(pt(cx+31f,120f+headShift).x,pt(cx+31f,120f+headShift).y)
                b=pt(cx+25f,136f+headShift); d=pt(cx+7f,143f+headShift); e=pt(cx-16f,136f+headShift); cubicTo(b.x,b.y,d.x,d.y,e.x,e.y); close()
            }
            drawPath(face, Color(0xFF3A323C))
            drawPath(face, Color(0xFFE7E0E7), style = Stroke(1.6f * scale))
            val hair=Path().apply {
                var a=pt(cx-43f,99f+headShift); moveTo(a.x,a.y)
                var b=pt(cx-48f,60f+headShift); var d=pt(cx-17f,34f+headShift); var e=pt(cx+8f,43f+headShift); cubicTo(b.x,b.y,d.x,d.y,e.x,e.y)
                b=pt(cx+24f,49f+headShift); d=pt(cx+28f,62f+headShift); e=pt(cx+27f,74f+headShift); cubicTo(b.x,b.y,d.x,d.y,e.x,e.y)
                b=pt(cx+7f,64f+headShift); d=pt(cx-18f,65f+headShift); e=pt(cx-43f,99f+headShift); cubicTo(b.x,b.y,d.x,d.y,e.x,e.y); close()
            }
            drawPath(hair, Color(0xFF1D1926))
            curve(cx+9f, 91f+headShift, cx+20f, 85f+headShift, cx+29f, 92f+headShift, Paper.copy(alpha=0.8f), 1.7f)
            circle(cx+20f, 98f+headShift, 2.1f, Ink)
            curve(cx+24f, 125f+headShift, cx+19f, 132f+headShift, cx+12f, 128f+headShift, Color(0x88F1E9F0), 1.2f)
            if (jawGlow > 0f) {
                val glow=Path().apply {
                    var a=pt(cx+3f,121f+headShift); moveTo(a.x,a.y)
                    var b=pt(cx+17f,118f+headShift); var d=pt(cx+30f,123f+headShift); var e=pt(cx+25f,137f+headShift); cubicTo(b.x,b.y,d.x,d.y,e.x,e.y)
                    b=pt(cx+12f,143f+headShift); quadraticTo(b.x,b.y,pt(cx+3f,121f+headShift).x,pt(cx+3f,121f+headShift).y); close()
                }
                drawPath(glow, Orange.copy(alpha=0.25f+0.38f*jawGlow))
                drawPath(glow, Orange.copy(alpha=0.82f), style=Stroke(1.3f*scale))
            }
        }

        drawRect(Color(0xFF101016), topLeft = Offset.Zero, size = size)
        circle(220f, 128f, 112f, Color.Transparent, Color(0x222C2A3A), 1.2f)
        val cycle = ((u % 1f) + 1f) % 1f
        when (demo) {
            "eye-tracking" -> {
                val mode: String
                val gx: Float
                val gy: Float
                if (phase == 0) { mode="center"; gx=0f; gy=0f }
                else if (phase == 1) { mode="horiz"; gx=kotlin.math.sin(u*2f*Math.PI.toFloat()); gy=0f }
                else if (phase == 2) { mode="vert"; gx=0f; gy=kotlin.math.sin(u*2f*Math.PI.toFloat()) }
                else if (cycle < 0.12f || (cycle >= 0.52f && cycle < 0.58f) || cycle >= 0.94f) { mode="center"; gx=0f; gy=0f }
                else if (cycle < 0.52f) { mode="horiz"; gx=kotlin.math.sin(((cycle-0.12f)/0.40f)*2f*Math.PI.toFloat()); gy=0f }
                else { mode="vert"; gx=0f; gy=kotlin.math.sin(((cycle-0.58f)/0.36f)*2f*Math.PI.toFloat()) }
                val face=Path().apply {
                    var a=pt(132f,194f); moveTo(a.x,a.y)
                    var b=pt(123f,139f); var d=pt(130f,69f); var e=pt(153f,49f); cubicTo(b.x,b.y,d.x,d.y,e.x,e.y)
                    b=pt(220f,37f); d=pt(287f,49f); e=pt(308f,69f); cubicTo(b.x,b.y,d.x,d.y,e.x,e.y)
                    b=pt(331f,139f); d=pt(318f,177f); e=pt(308f,194f); cubicTo(b.x,b.y,d.x,d.y,e.x,e.y)
                    b=pt(270f,210f); d=pt(170f,210f); e=pt(132f,194f); cubicTo(b.x,b.y,d.x,d.y,e.x,e.y); close()
                }
                drawPath(face, Color(0xFF2D2732))
                drawPath(face, Color(0xBFEDE7EF), style=Stroke(1.5f*scale))
                for (ex in listOf(178f,262f)) {
                    curve(ex-25f, 116f, ex, 100f, ex+25f, 116f, Paper.copy(alpha=0.9f), 2.2f)
                    curve(ex-25f, 117f, ex, 130f, ex+25f, 117f, Color(0x99E7DDE8), 1.3f)
                    circle(ex+gx*8.5f, 117f+gy*5f, 8.5f, Color(0xFF493D75), Color(0xFF9D8DD0), 1.2f)
                    circle(ex+gx*8.5f, 117f+gy*5f, 3.2f, Ink)
                }
                curve(220f, 119f, 214f, 150f, 220f, 157f, Color(0x779F95A4), 1.5f)
                curve(208f, 165f, 220f, 171f, 232f, 165f, Color(0x779F95A4), 1.4f)
                line(144f, 177f, 296f, 177f, Orange.copy(alpha=if(mode=="horiz")0.94f else 0.35f), 2.2f)
                arrow(144f, 177f, 220f, 177f, 296f, 177f, Orange.copy(alpha=if(mode=="horiz")0.94f else 0.35f), 2f)
                arrow(354f, 83f, 354f, 130f, 354f, 180f, Purple.copy(alpha=if(mode=="vert")0.96f else 0.35f), 2f)
                if (mode=="horiz") circle(220f+gx*61f,177f,4f,Color(0xFFFFA06B))
                if (mode=="vert") circle(354f,130f+gy*39f,4f,Color(0xFFC4B5FD))
            }
            "eye-relaxation" -> {
                val far = when (phase) { 0 -> 0f; 1,2 -> 1f; else -> if (cycle<0.24f) 0f else if (cycle<0.42f) ((cycle-0.24f)/0.18f).coerceIn(0f,1f) else if(cycle<0.90f)1f else (1f-(cycle-0.90f)/0.10f).coerceIn(0f,1f) }
                val blink=if(phase==2) 0.72f+0.28f*kotlin.math.sin(u*2f*Math.PI.toFloat()) else if(phase<0 && cycle>0.70f && cycle<0.90f) kotlin.math.sin(((cycle-0.70f)/0.20f)*Math.PI.toFloat()) else 0f
                drawProfileFace(102f,116f)
                drawRect(Color(0x22FF6B1A),topLeft=pt(212f,72f),size=androidx.compose.ui.geometry.Size(28f*scale,42f*scale))
                drawRect(Color(0x88FF9D65),topLeft=pt(212f,72f),size=androidx.compose.ui.geometry.Size(28f*scale,42f*scale),style=Stroke(1.5f*scale))
                drawRect(Color(0x221678F0),topLeft=pt(336f,56f),size=androidx.compose.ui.geometry.Size(72f*scale,72f*scale))
                drawRect(Purple.copy(alpha=0.25f+0.55f*far),topLeft=pt(336f,56f),size=androidx.compose.ui.geometry.Size(72f*scale,72f*scale),style=Stroke(1.6f*scale))
                curve(344f, 113f, 360f, 89f, 372f, 105f, Purple.copy(alpha=0.75f), 1.4f)
                curve(372f,105f,384f,87f,400f,113f,Purple.copy(alpha=0.75f),1.4f)
                val targetX=226f+146f*far
                arrow(150f, 116f, (150f+targetX)/2f, 116f, targetX, 116f, if(far>0.5f) Purple else Orange, 2f)
                circle(targetX,116f,if(far>0.5f)11f else 5.5f,Color.Transparent,if(far>0.5f)Purple else Orange,2f)
                if(blink>0.5f) line(116f,94f,129f,95f,Purple.copy(alpha=blink),2f)
                arrow(254f, 166f, 300f, 166f, 344f, 166f, Purple.copy(alpha=0.8f), 2f)
            }
            "lymphatic-massage" -> {
                val stage = if(phase in 0..2) phase else (cycle*3f).toInt().coerceAtMost(2)
                val p = if(phase in 0..2) (kotlin.math.sin(u*2f*Math.PI.toFloat()-Math.PI.toFloat()/2f)+1f)*0.5f else (cycle*3f-stage).coerceIn(0f,1f)
                drawFrontBust(neckGlow=if(stage==2)0.8f else 0.15f)
                for(s in listOf(-1f,1f)){
                    arrow(220f+s*6f,76f,220f+s*23f,70f,220f+s*40f,86f,Orange.copy(alpha=if(stage==0)0.95f else 0.25f),2.3f)
                    arrow(220f+s*13f,126f,220f+s*28f,123f,220f+s*42f,116f,Orange.copy(alpha=if(stage==1)0.95f else 0.25f),2.3f)
                    arrow(220f+s*34f,150f,220f+s*29f,178f,220f+s*24f,201f,Purple.copy(alpha=if(stage==2)0.96f else 0.25f),2.3f)
                    val fx=when(stage){0->220f+s*(8f+30f*p);1->220f+s*(14f+27f*p);else->220f+s*(34f-10f*p)}
                    val fy=when(stage){0->76f+9f*p;1->127f-11f*p;else->150f+51f*p}
                    finger(fx,fy)
                }
            }
            "under-eye-massage" -> {
                val p=when(phase){0->0.15f;2->0.85f;else->if(phase==1)(kotlin.math.sin(u*2f*Math.PI.toFloat()-Math.PI.toFloat()/2f)+1f)*0.5f else if(cycle<0.20f)0.08f else if(cycle<0.72f)((cycle-0.20f)/0.52f) else 0.92f}
                drawFrontBust()
                for(s in listOf(-1f,1f)){
                    val ex=220f+s*42f
                    circle(ex,112f,18f,Color(0x222F2A45),Color(0x99C4B5FD),1.4f)
                    curve(220f+s*20f,136f,220f+s*46f,141f,220f+s*72f,128f,Color(0x99FFC08F),1.2f)
                    arrow(220f+s*22f,140f,220f+s*48f,147f,220f+s*74f,128f,Orange,2.1f)
                    finger(220f+s*(22f+50f*p),140f-12f*p)
                    circle(ex,112f,25f,Purple.copy(alpha=0.02f),Purple.copy(alpha=0.32f+0.5f*p),1.1f)
                }
            }
            "jawline-massage" -> {
                val p=when(phase){0->0.08f;1->0.15f+0.57f*((kotlin.math.sin(u*2f*Math.PI.toFloat()-Math.PI.toFloat()/2f)+1f)*0.5f);2->0.68f+0.32f*((kotlin.math.sin(u*2f*Math.PI.toFloat()-Math.PI.toFloat()/2f)+1f)*0.5f);else->cycle}
                drawFrontBust(jawGlow=0.9f)
                for(s in listOf(-1f,1f)){
                    arrow(220f+s*6f,170f,220f+s*35f,155f,220f+s*43f,132f,Orange,2.5f)
                    val k=if(p<0.68f)p/0.68f else (p-0.68f)/0.32f
                    val fx=if(p<0.68f)220f+s*(7f+29f*k) else 220f+s*(36f+7f*k)
                    val fy=if(p<0.68f)170f-22f*k else 148f-20f*k
                    finger(fx,fy)
                }
            }
            "cheek-massage" -> {
                val p=when(phase){0->0.10f;2->0.94f;else->(kotlin.math.sin(u*2f*Math.PI.toFloat()-Math.PI.toFloat()/2f)+1f)*0.5f}
                drawFrontBust(cheekGlow=0.95f)
                for(s in listOf(-1f,1f)){
                    arrow(220f+s*13f,130f,220f+s*29f,126f,220f+s*42f,114f,Orange,2.4f)
                    arrow(220f+s*15f,140f,220f+s*30f,136f,220f+s*41f,122f,Purple.copy(alpha=0.75f),1.8f)
                    finger(220f+s*(14f+27f*p),133f-16f*p)
                }
            }
            "forehead-massage" -> {
                val circleMode=phase==2 || (phase<0 && cycle>=0.42f && cycle<0.90f)
                val p=if(phase==0)0.15f else if(phase==1 || phase<0 && !circleMode)(kotlin.math.sin(u*2f*Math.PI.toFloat()-Math.PI.toFloat()/2f)+1f)*0.5f else cycle
                drawFrontBust(browGlow=0.9f)
                for(s in listOf(-1f,1f)){
                    val tx=220f+s*38f
                    arrow(220f+s*6f,78f,220f+s*22f,73f,220f+s*36f,84f,Orange.copy(alpha=if(circleMode)0.3f else 0.95f),2.3f)
                    if(circleMode){
                        circle(tx,96f,11f,Color.Transparent,Purple,2f)
                        circle(tx+ kotlin.math.cos(p*2f*Math.PI.toFloat()*s)*8f,96f+kotlin.math.sin(p*2f*Math.PI.toFloat()*s)*8f,4.5f,Orange)
                    } else finger(220f+s*(7f+29f*p),78f+8f*p)
                }
            }
            "masseter-massage" -> {
                val relax=when(phase){0->0.25f;1->0.65f;2->1f;else->cycle}
                drawProfileFace(190f,118f,jawGlow=relax)
                val muscle=Path().apply {
                    var a=pt(198f,112f); moveTo(a.x,a.y)
                    var b=pt(208f,111f); var d=pt(213f,124f); var e=pt(210f,144f); cubicTo(b.x,b.y,d.x,d.y,e.x,e.y)
                    lineTo(pt(199f,140f).x,pt(199f,140f).y)
                    b=pt(194f,125f); quadraticTo(b.x,b.y,pt(198f,112f).x,pt(198f,112f).y); close()
                }
                drawPath(muscle,Orange.copy(alpha=0.28f+0.42f*relax))
                drawPath(muscle,Orange.copy(alpha=0.8f),style=Stroke(1.3f*scale))
                circle(204f,128f,10f,Color.Transparent,Orange,1.8f)
                finger(204f+5f*kotlin.math.cos(u*4f*Math.PI.toFloat()),128f+5f*kotlin.math.sin(u*4f*Math.PI.toFloat()))
                drawRect(Color(0xCC0D0D15),topLeft=pt(292f,63f),size=androidx.compose.ui.geometry.Size(122f*scale,111f*scale))
                drawRect(Purple.copy(alpha=0.35f),topLeft=pt(292f,63f),size=androidx.compose.ui.geometry.Size(122f*scale,111f*scale),style=Stroke(1.2f*scale))
                line(323f,105f,384f,105f,Paper.copy(alpha=0.8f),7f)
                line(323f,129f+relax*2f,384f,129f+relax*2f,Paper.copy(alpha=0.8f),7f)
                arrow(354f,113f,354f,120f,354f,126f,Purple,1.8f)
            }
            "neck-curls" -> {
                val flex=when(phase){0->0.08f;1->0.78f;2->0.24f;else->(kotlin.math.sin(u*2f*Math.PI.toFloat()-Math.PI.toFloat()/2f)+1f)*0.5f}
                drawProfileFace(184f,122f,jawGlow=0.2f,pitch=flex)
                curve(174f,163f,202f,180f,208f,195f,Orange.copy(alpha=0.35f+0.5f*flex),3f)
                curve(203f,163f,215f,180f,214f,196f,Orange.copy(alpha=0.35f+0.5f*flex),3f)
                arrow(232f,108f,250f,94f,252f,76f,Orange,2.5f)
                line(104f,216f,302f,216f,Color(0x668D8996),3f)
                circle(185f,184f,12f,Orange.copy(alpha=0.08f+0.10f*flex),Orange.copy(alpha=0.55f),1.2f)
            }
        }
    }
}

@Composable
private fun LegacyPracticeMotionDemo(step: PracticeStep, view: String, phase: Int) {
    val transition = rememberInfiniteTransition(label = "practice-demo")
    val motion by transition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(animation = tween(2200), repeatMode = RepeatMode.Reverse),
        label = "practice-motion"
    )
    val pulse by transition.animateFloat(
        initialValue = 0.25f,
        targetValue = 0.85f,
        animationSpec = infiniteRepeatable(animation = tween(1500), repeatMode = RepeatMode.Reverse),
        label = "practice-pulse"
    )
    val sway = kotlin.math.sin(motion * Math.PI.toFloat() * 2f)
    val demo = step.demo
    val isProfile = view == "profile"
    val activeOrange = Orange.copy(alpha = if (phase < 0) pulse else 0.75f)
    Canvas(Modifier.fillMaxWidth().height(204.dp)) {
        val scale = size.width / 320f
        val x = size.width * if (isProfile) 0.52f else 0.5f
        val y = size.height * 0.33f
        val headShift = when (demo) {
            "chin-tuck" -> sway * 7f * scale
            "neck-tilt" -> sway * 5f * scale
            "eye-tracking" -> sway * 8f * scale
            else -> 0f
        }
        val headX = x + headShift
        val headR = 31f * scale
        val neckTop = y + headR * 0.78f
        val shoulderY = size.height * 0.55f
        val waistY = size.height * 0.78f
        val torso = Path().apply {
            moveTo(x - 16f * scale, neckTop)
            cubicTo(x - 26f * scale, shoulderY - 18f * scale, x - 65f * scale, shoulderY - 12f * scale, x - 76f * scale, shoulderY + 25f * scale)
            lineTo(x - 66f * scale, waistY)
            lineTo(x + 66f * scale, waistY)
            lineTo(x + 76f * scale, shoulderY + 25f * scale)
            cubicTo(x + 65f * scale, shoulderY - 12f * scale, x + 26f * scale, shoulderY - 18f * scale, x + 16f * scale, neckTop)
            close()
        }
        drawPath(torso, Color(0xFF35353C))
        drawPath(torso, Muted.copy(alpha = 0.65f), style = Stroke(width = 1.4f * scale))

        // Neck, head and face profile/front silhouette.
        drawLine(Muted.copy(alpha = 0.85f), Offset(x - 10f * scale, neckTop), Offset(x - 12f * scale, shoulderY - 6f * scale), 8f * scale)
        drawLine(Muted.copy(alpha = 0.85f), Offset(x + 10f * scale, neckTop), Offset(x + 12f * scale, shoulderY - 6f * scale), 8f * scale)
        drawCircle(Color(0xFFB88B75), headR, Offset(headX, y))
        drawCircle(Color(0xFF6D4C41), headR, Offset(headX, y), style = Stroke(width = 1.3f * scale))
        if (isProfile) {
            val nose = Path().apply {
                moveTo(headX + headR * 0.65f, y - 2f * scale)
                lineTo(headX + headR + 7f * scale, y + 5f * scale)
                lineTo(headX + headR * 0.55f, y + 9f * scale)
            }
            drawPath(nose, Color(0xFF6D4C41), style = Stroke(width = 2f * scale))
            drawCircle(Ink, 2.2f * scale, Offset(headX + 13f * scale, y - 7f * scale))
            drawLine(Color(0xFF6D4C41), Offset(headX + 17f * scale, y + 14f * scale), Offset(headX + 25f * scale, y + 14f * scale), 1.5f * scale)
        } else {
            drawCircle(Ink, 2.1f * scale, Offset(headX - 10f * scale, y - 4f * scale))
            drawCircle(Ink, 2.1f * scale, Offset(headX + 10f * scale, y - 4f * scale))
            drawLine(Color(0xFF6D4C41), Offset(headX - 7f * scale, y + 15f * scale), Offset(headX + 7f * scale, y + 15f * scale), 1.5f * scale)
        }
        drawLine(Orange.copy(alpha = 0.65f), Offset(x - 22f * scale, shoulderY + 4f * scale), Offset(x + 22f * scale, shoulderY + 4f * scale), 2f * scale)

        // Arms and legs. Selected demos subtly animate the relevant joint.
        val armSwing = when (demo) {
            "chest-stretch", "pull-apart", "wall-angels", "groom-brows", "spf-apply" -> sway * 18f * scale
            else -> 0f
        }
        val armY = if (demo == "chest-stretch" || demo == "wall-angels") shoulderY - 12f * scale else shoulderY + 12f * scale
        drawLine(Muted, Offset(x - 56f * scale, armY), Offset(x - 87f * scale - armSwing, armY + 38f * scale), 8f * scale)
        drawLine(Muted, Offset(x + 56f * scale, armY), Offset(x + 87f * scale + armSwing, armY + 38f * scale), 8f * scale)
        val knee = if (demo == "squat-hinge" || demo == "brisk-walk") sway * 12f * scale else 0f
        drawLine(Muted, Offset(x - 25f * scale, waistY), Offset(x - 31f * scale - knee, size.height - 18f * scale), 9f * scale)
        drawLine(Muted, Offset(x + 25f * scale, waistY), Offset(x + 31f * scale + knee, size.height - 18f * scale), 9f * scale)

        // R10 exercise-specific emphasis: arrows, breath rings and target zones.
        when (demo) {
            "chin-tuck", "neck-tilt", "neck-curls" -> {
                drawCircle(activeOrange, 14f * scale, Offset(headX, y + headR + 2f * scale), style = Stroke(width = 3f * scale))
                val from = Offset(headX + 54f * scale, y + 8f * scale)
                val to = Offset(headX + 28f * scale, y + 8f * scale)
                drawLine(activeOrange, from, to, 3f * scale)
                drawLine(activeOrange, to, Offset(to.x + 8f * scale, to.y - 7f * scale), 3f * scale)
                drawLine(activeOrange, to, Offset(to.x + 8f * scale, to.y + 7f * scale), 3f * scale)
            }
            "box-breath", "nasal-breathe" -> {
                val r = (29f + 12f * motion) * scale
                drawCircle(activeOrange, r, Offset(x, shoulderY + 20f * scale), style = Stroke(width = 2f * scale))
                drawCircle(activeOrange.copy(alpha = 0.35f), r + 8f * scale, Offset(x, shoulderY + 20f * scale), style = Stroke(width = 1f * scale))
            }
            "dental-brush" -> {
                drawLine(activeOrange, Offset(headX - 16f * scale, y + 17f * scale), Offset(headX + 16f * scale, y + 17f * scale), 4f * scale)
                drawLine(Paper, Offset(headX - 18f * scale, y + 13f * scale), Offset(headX + 18f * scale, y + 13f * scale), 2f * scale)
            }
            "eye-tracking", "eye-relaxation" -> {
                drawCircle(activeOrange, 10f * scale, Offset(headX + sway * 8f * scale, y - 4f * scale), style = Stroke(width = 2f * scale))
                drawLine(activeOrange, Offset(headX - 44f * scale, y - 4f * scale), Offset(headX + 44f * scale, y - 4f * scale), 1.5f * scale)
            }
            "squat-hinge", "hip-flexor", "brisk-walk" -> {
                drawCircle(activeOrange, 8f * scale, Offset(x + 31f * scale + knee, size.height - 18f * scale), style = Stroke(width = 2.5f * scale))
                drawLine(activeOrange, Offset(x - 95f * scale, shoulderY + 30f * scale), Offset(x + 95f * scale, shoulderY + 30f * scale), 1f * scale)
            }
            else -> {
                drawCircle(activeOrange, 17f * scale, Offset(x, shoulderY + 5f * scale), style = Stroke(width = 2.4f * scale))
                val sweep = Path().apply {
                    moveTo(x - 88f * scale, shoulderY + 25f * scale)
                    cubicTo(x - 45f * scale, shoulderY - 8f * scale, x + 50f * scale, shoulderY - 8f * scale, x + 88f * scale, shoulderY + 25f * scale)
                }
                drawPath(sweep, activeOrange, style = Stroke(width = 2f * scale))
            }
        }
        drawCircle(Orange.copy(alpha = pulse), 3f * scale, Offset(x, 12f * scale))
    }
}

@Composable
internal fun PracticeScreen(
    guide: Guide,
    routine: PracticeRoutine?,
    stats: PracticeStats,
    resume: PracticeResume?,
    onBack: () -> Unit,
    onSaveResume: (PracticeResume) -> Unit,
    onClearResume: () -> Unit,
    onFinish: (Int) -> Unit
) {
    val steps = remember(guide.id, routine) {
        routine?.steps?.takeIf { it.isNotEmpty() } ?: guide.steps.mapIndexed { index, cue ->
            PracticeStep("Step " + (index + 1), "hold", 1, 0, 30, "box-breath", null, listOf("front"), emptyList(), "Guided", cue)
        }
    }
    val startStep = (resume?.step ?: 0).coerceIn(0, (steps.size - 1).coerceAtLeast(0))
    var stepIndex by rememberSaveable(guide.id) { mutableIntStateOf(startStep) }
    var remaining by rememberSaveable(guide.id) {
        mutableIntStateOf(resume?.remaining ?: steps.getOrNull(startStep)?.sec ?: 0)
    }
    var elapsed by rememberSaveable(guide.id) { mutableIntStateOf(resume?.elapsedSeconds ?: 0) }
    var running by rememberSaveable(guide.id) { mutableStateOf(false) }
    var repSet by rememberSaveable(guide.id) { mutableIntStateOf(resume?.repSet ?: 1) }
    var repCount by rememberSaveable(guide.id) { mutableIntStateOf(resume?.repCount ?: 0) }
    var view by rememberSaveable(guide.id) { mutableStateOf(resume?.view ?: "front") }
    var phase by rememberSaveable(guide.id) { mutableIntStateOf(resume?.phase ?: -1) }
    var completed by rememberSaveable(guide.id) { mutableStateOf(false) }
    val current = steps.getOrNull(stepIndex)
    LaunchedEffect(running, stepIndex) {
        while (running && remaining > 0) {
            delay(1000)
            if (running) {
                remaining = (remaining - 1).coerceAtLeast(0)
                elapsed += 1
            }
        }
        if (remaining == 0) running = false
    }
    LaunchedEffect(stepIndex, remaining, elapsed, repSet, repCount, view, phase, running) {
        if (!completed) onSaveResume(
            PracticeResume(guide.id, stepIndex, remaining, elapsed, repSet, repCount, view, phase, !running)
        )
    }

    fun saveAndExit() {
        running = false
        onSaveResume(PracticeResume(guide.id, stepIndex, remaining, elapsed, repSet, repCount, view, phase, true))
        onBack()
    }
    fun nextStep() {
        running = false
        if (stepIndex < steps.lastIndex) {
            stepIndex += 1
            val next = steps[stepIndex]
            remaining = if (next.kind == "reps") 0 else next.sec
            repSet = 1
            repCount = 0
            phase = -1
            view = next.views.firstOrNull() ?: "front"
        } else {
            completed = true
        }
    }

    if (completed) {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = { saveAndExit() }) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Назад", tint = Paper) }
                Text(localizedUiText("Практика завершена"), color = Paper, fontSize = 21.sp, fontWeight = FontWeight.Bold)
            }
            Panel {
                Text(guide.title, color = Orange, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                Text(String.format(Locale.US, "%02d:%02d", elapsed / 60, elapsed % 60), color = Paper, fontSize = 42.sp, fontWeight = FontWeight.Bold)
                Text(localizedUiText("Выполнено шагов: ${steps.size} / ${steps.size}"), color = Muted, fontSize = 12.sp)
                Text(localizedUiText("Всего завершённых сессий: ${stats.count}"), color = Muted, fontSize = 12.sp)
                AccentButton(localizedUiText("Сохранить результат"), {
                    onClearResume()
                    onFinish(elapsed)
                }, Modifier.fillMaxWidth())
            }
        }
        return
    }

    if (current == null) {
        EmptyScreen(localizedUiText("Практика не найдена")) { saveAndExit() }
        return
    }
    val isReps = current.kind == "reps"
    val sets = current.sets.coerceAtLeast(1)
    val repsTarget = current.repsTarget.coerceAtLeast(1)
    val repsComplete = isReps && repCount >= repsTarget
    val allSetsComplete = isReps && repSet >= sets && repsComplete
    val views = current.views.ifEmpty { listOf("front") }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(11.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = ::saveAndExit) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Сохранить и выйти", tint = Paper) }
            Column(Modifier.weight(1f)) {
                Text("ASCEND PRACTICE", color = Orange, fontSize = 9.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
                Text(guide.title, color = Paper, fontSize = 17.sp, fontWeight = FontWeight.SemiBold, maxLines = 2)
                Text(routine?.mode ?: "Guided step-by-step practice", color = Muted, fontSize = 10.sp)
            }
            Text("${stepIndex + 1} / ${steps.size}", color = Orange, fontSize = 12.sp, fontWeight = FontWeight.Bold)
        }
        Panel {
            Row(verticalAlignment = Alignment.CenterVertically) {
                SectionLabel(localizedUiText("ПРОГРЕСС ПРАКТИКИ"))
                Spacer(Modifier.weight(1f))
                Text(localizedUiText("${stats.count} сессий"), color = Muted, fontSize = 10.sp)
            }
            Spacer(Modifier.height(7.dp))
            Box(Modifier.fillMaxWidth().height(7.dp).clip(CircleShape).background(Line)) {
                Box(Modifier.fillMaxWidth((stepIndex + 1).toFloat() / steps.size.toFloat()).height(7.dp).clip(CircleShape).background(Orange))
            }
            Text(localizedUiText("Общее время ${(routine?.totalSeconds ?: steps.sumOf { it.sec }) / 60} мин · Выполнено раньше: ${stats.count}"), color = Muted, fontSize = 10.sp)
        }
        Panel {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(current.demo.uppercase(Locale.US).replace('-', ' '), color = Orange, fontSize = 9.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                if (views.size > 1) {
                    views.forEach { angle ->
                        FilterChip(selected = view == angle, onClick = { view = angle }, label = { Text(if (angle == "front") "Спереди" else "Профиль", fontSize = 10.sp) })
                    }
                }
            }
            Spacer(Modifier.height(16.dp))
            Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(SurfaceTwo).padding(horizontal = 10.dp)) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    PracticeMotionDemo(current, view, phase)
                    Text(localizedUiText("ДВИЖЕНИЕ · ${current.rigId ?: current.demo}"), color = Muted, fontSize = 9.sp, fontWeight = FontWeight.Bold)
                }
            }
            if (current.phases.isNotEmpty()) {
                Spacer(Modifier.height(10.dp))
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    FilterChip(selected = phase < 0, onClick = { phase = -1 }, label = { Text(localizedUiText("Весь цикл"), fontSize = 10.sp) })
                    current.phases.forEachIndexed { index, label ->
                        FilterChip(selected = phase == index, onClick = { phase = index }, label = { Text(label, fontSize = 10.sp) })
                    }
                }
                Text(if (phase < 0) "Полная последовательность" else "Фаза ${phase + 1}: ${current.phases.getOrNull(phase).orEmpty()}", color = Muted, fontSize = 10.sp)
            }
        }
        Panel {
            SectionLabel(localizedUiText("ШАГ ${stepIndex + 1}"))
            Text(current.title, color = Paper, fontSize = 21.sp, fontWeight = FontWeight.Bold)
            if (current.reps.isNotBlank()) Text(current.reps, color = Orange, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.height(8.dp))
            Text(current.cue, color = Paper, fontSize = 13.sp, lineHeight = 19.sp)
            Spacer(Modifier.height(8.dp))
            Text(localizedUiText("Выполняй мягко и без боли. Остановись при дискомфорте."), color = Muted, fontSize = 11.sp)
        }
        Panel {
            if (isReps) {
                SectionLabel(localizedUiText("ПОВТОРЫ И ПОДХОДЫ"))
                Text(localizedUiText("Подход ${repSet.coerceAtMost(sets)} / $sets"), color = Muted, fontSize = 11.sp)
                Text("$repCount / $repsTarget", color = Paper, fontSize = 42.sp, fontWeight = FontWeight.Bold)
                Box(Modifier.fillMaxWidth().height(7.dp).clip(CircleShape).background(Line)) {
                    Box(Modifier.fillMaxWidth((repCount.toFloat() / repsTarget).coerceIn(0f,1f)).height(7.dp).clip(CircleShape).background(Orange))
                }
                Spacer(Modifier.height(9.dp))
                when {
                    allSetsComplete -> AccentButton(localizedUiText("Шаг выполнен"), ::nextStep, Modifier.fillMaxWidth())
                    repsComplete -> AccentButton(localizedUiText("Следующий подход"), { repSet += 1; repCount = 0 }, Modifier.fillMaxWidth())
                    else -> AccentButton(localizedUiText("Добавить повтор"), { repCount = (repCount + 1).coerceAtMost(repsTarget) }, Modifier.fillMaxWidth())
                }
                OutlineAction(localizedUiText("Сбросить повторы"), { repSet = 1; repCount = 0 }, Modifier.fillMaxWidth())
            } else if (current.sec > 0) {
                SectionLabel(localizedUiText("ТАЙМЕР ШАГА"))
                Text(String.format(Locale.US, "%02d:%02d", remaining / 60, remaining % 60), color = Paper, fontSize = 46.sp, fontWeight = FontWeight.Bold)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    AccentButton(if (running) "Пауза" else "Старт", { if (remaining > 0) running = !running }, Modifier.weight(1f), remaining > 0)
                    OutlineAction(localizedUiText("Сбросить"), { running = false; remaining = current.sec }, Modifier.weight(1f))
                }
                AccentButton(if (stepIndex == steps.lastIndex) "Завершить практику" else "Следующий шаг", ::nextStep, Modifier.fillMaxWidth(), remaining == 0)
            } else {
                SectionLabel(localizedUiText("СВОЙ ТЕМП"))
                Text(localizedUiText("Выполни рекомендацию в комфортном темпе."), color = Muted, fontSize = 12.sp)
                AccentButton(if (stepIndex == steps.lastIndex) "Завершить практику" else "Шаг выполнен", ::nextStep, Modifier.fillMaxWidth())
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlineAction(localizedUiText("Предыдущий шаг"), {
                if (stepIndex > 0) {
                    running = false
                    stepIndex -= 1
                    val prev = steps[stepIndex]
                    remaining = if (prev.kind == "reps") 0 else prev.sec
                    repSet = 1; repCount = 0; phase = -1; view = prev.views.firstOrNull() ?: "front"
                }
            }, Modifier.weight(1f))
            AccentButton(if (stepIndex == steps.lastIndex) "Готово" else "Пропустить шаг", ::nextStep, Modifier.weight(1f))
        }
    }
}
