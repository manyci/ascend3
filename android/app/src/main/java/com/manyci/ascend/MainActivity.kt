package com.manyci.ascend

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.MenuBook
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Send
import androidx.compose.material.icons.filled.Timeline
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Divider
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.core.stringSetPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID

private val Context.ascendDataStore by preferencesDataStore(name = "ascend_native")
private val XP_KEY = intPreferencesKey("xp")
private val TASKS_DONE_KEY = stringSetPreferencesKey("completed_tasks")
private val TASK_DATE_KEY = stringPreferencesKey("task_date")
private val NICKNAME_KEY = stringPreferencesKey("nickname")
private val CLIENT_ID_KEY = stringPreferencesKey("client_id")
private val PLAN_JSON_KEY = stringPreferencesKey("personal_plan_json")
private val PLAN_COMPLETED_TASKS_KEY = stringSetPreferencesKey("personal_plan_completed_tasks")
private val MENTOR_CHAT_HISTORY_KEY = stringPreferencesKey("mentor_chat_history_json")

private val Ink = Color(0xFF070709)
private val SurfaceOne = Color(0xFF111114)
private val SurfaceTwo = Color(0xFF18181C)
private val Line = Color(0xFF29292F)
private val Paper = Color(0xFFF5F5F7)
private val Muted = Color(0xFF8B8B93)
private val Orange = Color(0xFFFF6B1A)
private val Green = Color(0xFF22C55E)

private data class ProgressSnapshot(
    val xp: Int = 0,
    val completedTaskIds: Set<String> = emptySet(),
    val nickname: String = "Ascender"
)

private data class Guide(
    val id: String,
    val category: String,
    val title: String,
    val description: String,
    val improves: String,
    val mechanism: String,
    val steps: List<String>,
    val frequency: String,
    val timeline: String,
    val risks: String,
    val evidence: String,
    val effectiveness: Int
)

private data class HabitTask(
    val id: String,
    val title: String,
    val category: String,
    val xp: Int
)

private data class Category(val id: String, val label: String, val code: String)
private data class Catalog(
    val categories: List<Category>,
    val guides: List<Guide>,
    val tasks: List<HabitTask>
)

private enum class MainTab(val label: String) {
    HOME("Главная"), PLAN("План"), GUIDES("Гайды"), CHAT("Чат"), PROGRESS("Прогресс"), PROFILE("Профиль")
}


private data class ChatMessage(val role: String, val text: String)

private data class NativePlanTask(
    val id: String,
    val title: String,
    val description: String,
    val instructions: String,
    val mentorId: String,
    val durationMinutes: Int
)

private data class NativePlanDay(
    val dayNumber: Int,
    val title: String,
    val description: String,
    val isRecovery: Boolean,
    val tasks: List<NativePlanTask>
)

private data class NativePlan(
    val title: String,
    val description: String,
    val mainObjectives: List<String>,
    val focusAreas: List<String>,
    val days: List<NativePlanDay>
)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = android.graphics.Color.rgb(7, 7, 9)
        window.navigationBarColor = android.graphics.Color.rgb(7, 7, 9)
        val catalog = loadCatalog()
        setContent {
            MaterialTheme(colorScheme = darkColorScheme(
                primary = Orange,
                onPrimary = Ink,
                background = Ink,
                onBackground = Paper,
                surface = SurfaceOne,
                onSurface = Paper,
                surfaceVariant = SurfaceTwo,
                onSurfaceVariant = Muted,
                secondary = Green
            )) {
                AscendApp(catalog = catalog)
            }
        }
    }

    private fun loadCatalog(): Catalog {
        return try {
            val root = assets.open("guide_catalog.json").bufferedReader().use { JSONObject(it.readText()) }
            val categoryJson = root.getJSONArray("categories")
            val guideJson = root.getJSONArray("guides")
            val taskJson = root.getJSONArray("tasks")
            val categories = (0 until categoryJson.length()).map { i ->
                val item = categoryJson.getJSONObject(i)
                Category(item.getString("id"), item.getString("label"), item.getString("code"))
            }
            val guides = (0 until guideJson.length()).map { i ->
                val item = guideJson.getJSONObject(i)
                Guide(
                    id = item.getString("id"),
                    category = item.getString("category"),
                    title = item.getString("title"),
                    description = item.getString("description"),
                    improves = item.optString("improves"),
                    mechanism = item.optString("mechanism"),
                    steps = item.optJSONArray("steps").asStringList(),
                    frequency = item.optString("frequency"),
                    timeline = item.optString("timeline"),
                    risks = item.optString("risks"),
                    evidence = item.optString("evidence"),
                    effectiveness = item.optInt("effectiveness")
                )
            }
            val tasks = (0 until taskJson.length()).map { i ->
                val item = taskJson.getJSONObject(i)
                HabitTask(item.getString("id"), item.getString("title"), item.getString("category"), item.getInt("xp"))
            }
            Catalog(categories, guides, tasks)
        } catch (_: Exception) {
            Catalog(emptyList(), emptyList(), emptyList())
        }
    }
}

private fun JSONArray?.asStringList(): List<String> {
    if (this == null) return emptyList()
    return (0 until length()).mapNotNull { index -> optString(index).takeIf { it.isNotBlank() } }
}

@Composable
private fun AscendApp(catalog: Catalog) {
    val context = androidx.compose.ui.platform.LocalContext.current
    val scope = rememberCoroutineScope()
    val snapshot by context.ascendDataStore.data.map { prefs ->
        ProgressSnapshot(
            xp = prefs[XP_KEY] ?: 0,
            completedTaskIds = prefs[TASKS_DONE_KEY] ?: emptySet(),
            nickname = prefs[NICKNAME_KEY] ?: "Ascender"
        )
    }.collectAsState(initial = ProgressSnapshot())
    val planState by context.ascendDataStore.data.map { prefs ->
        (prefs[PLAN_JSON_KEY] ?: "") to (prefs[PLAN_COMPLETED_TASKS_KEY] ?: emptySet<String>())
    }.collectAsState(initial = "" to emptySet())
    val nativePlan = remember(planState.first) { parseNativePlan(planState.first) }

    val today = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
    var clientId by remember { mutableStateOf("") }
    LaunchedEffect(Unit) {
        val existing = context.ascendDataStore.data.first()[CLIENT_ID_KEY]
        if (!existing.isNullOrBlank()) {
            clientId = existing
        } else {
            val created = "android-" + UUID.randomUUID().toString().replace("-", "")
            context.ascendDataStore.edit { it[CLIENT_ID_KEY] = created }
            clientId = created
        }
    }
    LaunchedEffect(today) {
        context.ascendDataStore.edit { prefs ->
            if (prefs[TASK_DATE_KEY] != today) {
                prefs[TASK_DATE_KEY] = today
                prefs[TASKS_DONE_KEY] = emptySet()
            }
        }
    }

    var selectedTab by rememberSaveable { mutableStateOf(MainTab.HOME.name) }
    var selectedGuideId by rememberSaveable { mutableStateOf<String?>(null) }
    var searchQuery by rememberSaveable { mutableStateOf("") }

    val dailyTasks = remember(catalog.tasks, today) {
        catalog.tasks.sortedBy { "$today:${it.id}".hashCode() }.take(3)
    }
    val guideOfDay = remember(catalog.guides, today) {
        catalog.guides.getOrNull(kotlin.math.abs(today.hashCode()) % catalog.guides.size.coerceAtLeast(1))
    }

    Scaffold(
        containerColor = Ink,
        contentWindowInsets = WindowInsets(0, 0, 0, 0),
        bottomBar = {
            NavigationBar(
                containerColor = SurfaceOne,
                contentColor = Paper,
                modifier = Modifier.windowInsetsPadding(WindowInsets.navigationBars)
            ) {
                MainTab.entries.forEach { tab ->
                    val icon = when (tab) {
                        MainTab.HOME -> Icons.Filled.Home
                        MainTab.PLAN -> Icons.Filled.Check
                        MainTab.GUIDES -> Icons.Filled.MenuBook
                        MainTab.CHAT -> Icons.Outlined.ChatBubbleOutline
                        MainTab.PROGRESS -> Icons.Filled.Timeline
                        MainTab.PROFILE -> Icons.Filled.Person
                    }
                    NavigationBarItem(
                        selected = selectedTab == tab.name,
                        onClick = { selectedTab = tab.name; selectedGuideId = null },
                        icon = { Icon(icon, contentDescription = tab.label) },
                        label = { Text(tab.label, fontSize = 10.sp, maxLines = 1) },
                        alwaysShowLabel = true
                    )
                }
            }
        }
    ) { padding ->
        Box(Modifier.fillMaxSize().padding(padding)) {
            when (MainTab.valueOf(selectedTab)) {
                MainTab.HOME -> HomeScreen(
                    nickname = snapshot.nickname,
                    xp = snapshot.xp,
                    level = levelInfo(snapshot.xp).first,
                    progress = levelInfo(snapshot.xp).second,
                    tasks = dailyTasks,
                    completed = snapshot.completedTaskIds,
                    guideOfDay = guideOfDay,
                    onTaskToggle = { task ->
                        scope.launch {
                            context.ascendDataStore.edit { prefs ->
                                val done = (prefs[TASKS_DONE_KEY] ?: emptySet()).toMutableSet()
                                val currentXp = prefs[XP_KEY] ?: 0
                                if (task.id in done) {
                                    done.remove(task.id)
                                    prefs[XP_KEY] = (currentXp - task.xp).coerceAtLeast(0)
                                } else {
                                    done.add(task.id)
                                    prefs[XP_KEY] = currentXp + task.xp
                                }
                                prefs[TASKS_DONE_KEY] = done
                            }
                        }
                    },
                    onOpenGuides = { selectedTab = MainTab.GUIDES.name }
                )
                MainTab.PLAN -> PlanScreen(
                    clientId = clientId,
                    savedPlan = nativePlan,
                    completedTaskIds = planState.second,
                    onSavePlan = { rawPlan ->
                        scope.launch {
                            context.ascendDataStore.edit { prefs ->
                                prefs[PLAN_JSON_KEY] = rawPlan
                                prefs[PLAN_COMPLETED_TASKS_KEY] = emptySet()
                            }
                        }
                    },
                    onToggleTask = { taskId ->
                        scope.launch {
                            context.ascendDataStore.edit { prefs ->
                                val completed = (prefs[PLAN_COMPLETED_TASKS_KEY] ?: emptySet()).toMutableSet()
                                if (!completed.add(taskId)) completed.remove(taskId)
                                prefs[PLAN_COMPLETED_TASKS_KEY] = completed
                            }
                        }
                    }
                )
                MainTab.GUIDES -> {
                    val selected = catalog.guides.firstOrNull { it.id == selectedGuideId }
                    if (selected != null) {
                        GuideDetailScreen(selected, onBack = { selectedGuideId = null })
                    } else {
                        GuidesScreen(catalog, searchQuery, { searchQuery = it }, { selectedGuideId = it.id })
                    }
                }
                MainTab.CHAT -> ChatScreen(clientId = clientId, nickname = snapshot.nickname)
                MainTab.PROGRESS -> ProgressScreen(snapshot.xp, levelInfo(snapshot.xp).first, dailyTasks.size, snapshot.completedTaskIds.intersect(dailyTasks.map { it.id }.toSet()).size)
                MainTab.PROFILE -> ProfileScreen(
                    nickname = snapshot.nickname,
                    xp = snapshot.xp,
                    onSaveNickname = { name ->
                        scope.launch { context.ascendDataStore.edit { it[NICKNAME_KEY] = name.take(32).ifBlank { "Ascender" } } }
                    }
                )
            }
        }
    }
}

private fun levelInfo(xp: Int): Pair<Int, Float> {
    var level = 1
    while (level < 100) {
        val nextThreshold = 100 * level + 25 * (level - 1)
        if (xp < nextThreshold) {
            val previousThreshold = if (level == 1) 0 else 100 * (level - 1) + 25 * (level - 2)
            return level to ((xp - previousThreshold).toFloat() / (nextThreshold - previousThreshold)).coerceIn(0f, 1f)
        }
        level++
    }
    return level to 1f
}

@Composable
private fun HomeScreen(
    nickname: String,
    xp: Int,
    level: Int,
    progress: Float,
    tasks: List<HabitTask>,
    completed: Set<String>,
    guideOfDay: Guide?,
    onTaskToggle: (HabitTask) -> Unit,
    onOpenGuides: () -> Unit
) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp)) {
        Spacer(Modifier.height(20.dp))
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
            Column {
                Text("ASCEND", color = Paper, fontSize = 23.sp, fontWeight = FontWeight.Black, letterSpacing = 2.sp)
                Text("СТАНЬ ЛУЧШЕЙ ВЕРСИЕЙ СЕБЯ.", color = Muted, fontSize = 9.sp, letterSpacing = 1.6.sp)
            }
            Box(Modifier.size(42.dp).clip(CircleShape).background(SurfaceTwo).border(1.dp, Line, CircleShape), contentAlignment = Alignment.Center) {
                Text(nickname.take(1).uppercase(), color = Orange, fontWeight = FontWeight.Bold, fontSize = 18.sp)
            }
        }
        Spacer(Modifier.height(28.dp))
        Text("ТВОЙ ПУТЬ НАЧИНАЕТСЯ СЕГОДНЯ", color = Muted, fontSize = 11.sp, letterSpacing = 1.2.sp)
        Text("Стань сильнее.\nДень за днём.", color = Paper, fontSize = 31.sp, lineHeight = 36.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(22.dp))
        LevelCard(level, xp, progress)
        Spacer(Modifier.height(14.dp))
        SectionTitle("ФОКУС НА СЕГОДНЯ", "Отмечай выполненные привычки")
        Spacer(Modifier.height(10.dp))
        if (tasks.isEmpty()) {
            Panel { Text("Не удалось загрузить список заданий.", color = Muted) }
        } else {
            tasks.forEach { task ->
                HabitTaskCard(task, task.id in completed, onClick = { onTaskToggle(task) })
                Spacer(Modifier.height(8.dp))
            }
        }
        Spacer(Modifier.height(15.dp))
        SectionTitle("ГАЙД ДНЯ", "Один полезный шаг")
        guideOfDay?.let {
            Panel(modifier = Modifier.clickable(onClick = onOpenGuides)) {
                Text(it.category.uppercase(), color = Orange, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.4.sp)
                Spacer(Modifier.height(7.dp))
                Text(it.title, color = Paper, fontSize = 19.sp, fontWeight = FontWeight.SemiBold)
                Text(it.description, color = Muted, fontSize = 13.sp)
                Spacer(Modifier.height(10.dp))
                Text("ОТКРЫТЬ ГАЙД  →", color = Orange, fontSize = 11.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
            }
        }
        Spacer(Modifier.height(24.dp))
    }
}

@Composable
private fun LevelCard(level: Int, xp: Int, progress: Float) {
    Panel {
        Row(horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
            Column {
                Text("УРОВЕНЬ $level", color = Orange, fontSize = 11.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.2.sp)
                Text("$xp XP", color = Paper, fontSize = 29.sp, fontWeight = FontWeight.Bold)
            }
            Box(Modifier.size(54.dp).clip(CircleShape).background(SurfaceTwo), contentAlignment = Alignment.Center) {
                Text(level.toString(), color = Orange, fontSize = 24.sp, fontWeight = FontWeight.Bold)
            }
        }
        Spacer(Modifier.height(13.dp))
        Box(Modifier.fillMaxWidth().height(8.dp).clip(CircleShape).background(Line)) {
            Box(Modifier.fillMaxWidth(progress.coerceIn(0f, 1f)).height(8.dp).clip(CircleShape).background(Orange))
        }
        Spacer(Modifier.height(6.dp))
        Text("Путь к следующему уровню", color = Muted, fontSize = 11.sp)
    }
}

@Composable
private fun HabitTaskCard(task: HabitTask, done: Boolean, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(15.dp)).background(SurfaceOne).border(1.dp, if (done) Orange.copy(alpha = .55f) else Line, RoundedCornerShape(15.dp)).clickable(onClick = onClick).padding(14.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(Modifier.size(24.dp).clip(CircleShape).background(if (done) Orange else SurfaceTwo).border(1.dp, if (done) Orange else Muted, CircleShape), contentAlignment = Alignment.Center) {
            if (done) Icon(Icons.Filled.Check, contentDescription = "Выполнено", tint = Ink, modifier = Modifier.size(16.dp))
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(task.title, color = if (done) Muted else Paper, fontSize = 14.sp, fontWeight = FontWeight.Medium)
            Text(task.category.uppercase(), color = Muted, fontSize = 9.sp, letterSpacing = 1.sp)
        }
        Text(if (done) "ГОТОВО" else "+${task.xp} XP", color = if (done) Green else Orange, fontSize = 10.sp, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun GuidesScreen(catalog: Catalog, query: String, onQuery: (String) -> Unit, onSelect: (Guide) -> Unit) {
    var selectedCategory by rememberSaveable { mutableStateOf("all") }
    val filtered = catalog.guides.filter { guide ->
        (selectedCategory == "all" || guide.category == selectedCategory) &&
            (query.isBlank() || guide.title.contains(query, true) || guide.description.contains(query, true))
    }
    Column(Modifier.fillMaxSize().padding(horizontal = 18.dp)) {
        Spacer(Modifier.height(22.dp))
        ScreenTitle("Гайды", "Библиотека ASCEND • ${catalog.guides.size} материалов")
        Spacer(Modifier.height(14.dp))
        OutlinedTextField(
            value = query,
            onValueChange = onQuery,
            modifier = Modifier.fillMaxWidth(),
            placeholder = { Text("Поиск по гайдам…") },
            leadingIcon = { Icon(Icons.Outlined.Search, contentDescription = null) },
            singleLine = true,
            shape = RoundedCornerShape(14.dp)
        )
        Spacer(Modifier.height(10.dp))
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(7.dp)) {
            CategoryFilter("Все", selectedCategory == "all") { selectedCategory = "all" }
            catalog.categories.take(3).forEach { category ->
                CategoryFilter(category.label, selectedCategory == category.id) { selectedCategory = category.id }
            }
        }
        Spacer(Modifier.height(7.dp))
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(7.dp)) {
            catalog.categories.drop(3).forEach { category ->
                CategoryFilter(category.label, selectedCategory == category.id) { selectedCategory = category.id }
            }
        }
        Spacer(Modifier.height(12.dp))
        LazyColumn(verticalArrangement = Arrangement.spacedBy(9.dp)) {
            items(filtered, key = { it.id }) { guide ->
                Panel(modifier = Modifier.clickable { onSelect(guide) }) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(38.dp).clip(RoundedCornerShape(11.dp)).background(SurfaceTwo), contentAlignment = Alignment.Center) {
                            Text(guide.category.take(1).uppercase(), color = Orange, fontWeight = FontWeight.Bold)
                        }
                        Spacer(Modifier.width(11.dp))
                        Column(Modifier.weight(1f)) {
                            Text(guide.title, color = Paper, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                            Text(guide.description, color = Muted, fontSize = 11.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                        }
                        Text("${guide.effectiveness}/5", color = Orange, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }
    }
}

@Composable
private fun CategoryFilter(label: String, selected: Boolean, onClick: () -> Unit) {
    Box(Modifier.clip(CircleShape).background(if (selected) Orange else SurfaceTwo).clickable(onClick = onClick).padding(horizontal = 11.dp, vertical = 7.dp)) {
        Text(label, color = if (selected) Ink else Muted, fontSize = 10.sp, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun GuideDetailScreen(guide: Guide, onBack: () -> Unit) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp)) {
        Spacer(Modifier.height(18.dp))
        Text("← НАЗАД К ГАЙДАМ", color = Orange, fontSize = 11.sp, fontWeight = FontWeight.Bold, modifier = Modifier.clickable(onClick = onBack))
        Spacer(Modifier.height(20.dp))
        Text(guide.category.uppercase(), color = Orange, fontSize = 11.sp, letterSpacing = 1.5.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(7.dp))
        Text(guide.title, color = Paper, fontSize = 28.sp, lineHeight = 33.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(10.dp))
        Text(guide.description, color = Muted, fontSize = 15.sp)
        Spacer(Modifier.height(16.dp))
        InfoBlock("ЧТО УЛУЧШАЕТ", guide.improves)
        InfoBlock("КАК ЭТО РАБОТАЕТ", guide.mechanism)
        Spacer(Modifier.height(10.dp))
        Text("ПОШАГОВЫЙ ПЛАН", color = Orange, fontWeight = FontWeight.Bold, fontSize = 11.sp, letterSpacing = 1.2.sp)
        Spacer(Modifier.height(8.dp))
        guide.steps.forEachIndexed { index, step ->
            Row(Modifier.fillMaxWidth().padding(vertical = 5.dp), verticalAlignment = Alignment.Top) {
                Text("${index + 1}.", color = Orange, fontWeight = FontWeight.Bold, modifier = Modifier.width(25.dp))
                Text(step, color = Paper, fontSize = 14.sp)
            }
        }
        InfoBlock("ЧАСТОТА", guide.frequency)
        InfoBlock("КОГДА ЖДАТЬ РЕЗУЛЬТАТ", guide.timeline)
        InfoBlock("РИСКИ И ОГРАНИЧЕНИЯ", guide.risks)
        InfoBlock("УРОВЕНЬ ДОКАЗАТЕЛЬНОСТИ", guide.evidence)
        Spacer(Modifier.height(28.dp))
    }
}

@Composable
private fun InfoBlock(title: String, body: String) {
    if (body.isBlank()) return
    Panel(Modifier.fillMaxWidth().padding(vertical = 5.dp)) {
        Text(title, color = Orange, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
        Spacer(Modifier.height(5.dp))
        Text(body, color = Paper, fontSize = 13.sp, lineHeight = 19.sp)
    }
}

@Composable
private fun ChatScreen(clientId: String, nickname: String) {
    val context = androidx.compose.ui.platform.LocalContext.current
    val scope = rememberCoroutineScope()
    val storedHistory by context.ascendDataStore.data
        .map { prefs -> prefs[MENTOR_CHAT_HISTORY_KEY] ?: "{}" }
        .collectAsState(initial = "{}")

    var selectedMentor by rememberSaveable { mutableStateOf("barrett") }
    val messages = remember { mutableStateListOf<ChatMessage>() }
    var input by rememberSaveable(selectedMentor) { mutableStateOf("") }
    var sending by remember { mutableStateOf(false) }
    var error by rememberSaveable(selectedMentor) { mutableStateOf<String?>(null) }

    LaunchedEffect(selectedMentor, storedHistory) {
        messages.clear()
        messages.addAll(readMentorHistory(storedHistory, selectedMentor))
    }

    val mentorName = when (selectedMentor) {
        "chico" -> "Chico"
        "sean" -> "Sean"
        else -> "Barrett"
    }
    val mentorIntro = when (selectedMentor) {
        "chico" -> "Энергия, привычки и практичные решения без лишней сложности."
        "sean" -> "Стиль, подача, уверенность и внимание к деталям."
        else -> "Цели, дисциплина, стратегия и реалистичный следующий шаг."
    }

    Column(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 13.dp)) {
            ScreenTitle("AI-наставники", "Выбери собеседника")
            Spacer(Modifier.height(9.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                listOf("barrett" to "Barrett", "chico" to "Chico", "sean" to "Sean").forEach { option ->
                    val active = selectedMentor == option.first
                    Button(
                        onClick = {
                            selectedMentor = option.first
                            error = null
                        },
                        enabled = !sending,
                        modifier = Modifier.weight(1f),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = if (active) Orange else SurfaceTwo,
                            contentColor = if (active) Ink else Paper,
                            disabledContainerColor = if (active) Orange.copy(alpha = 0.55f) else SurfaceTwo
                        ),
                        shape = RoundedCornerShape(11.dp)
                    ) {
                        Text(option.second, fontSize = 11.sp, maxLines = 1)
                    }
                }
            }
            Spacer(Modifier.height(7.dp))
            Text(mentorIntro, color = Muted, fontSize = 11.sp, lineHeight = 15.sp)
            Text("История каждого наставника сохраняется локально на этом устройстве. Сообщения отправляются на сервер ASCEND и AI-провайдеру.", color = Muted, fontSize = 9.sp, lineHeight = 13.sp)
        }
        HorizontalDivider(color = Line)
        LazyColumn(
            Modifier.weight(1f).fillMaxWidth().padding(horizontal = 15.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            if (messages.isEmpty()) {
                item {
                    Panel {
                        Text("Привет. Я " + mentorName + ".", color = Orange, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                        Text(mentorIntro + " Расскажи, над чем хочешь поработать.", color = Paper, fontSize = 14.sp)
                    }
                }
            }
            items(messages) { message ->
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = if (message.role == "user") Arrangement.End else Arrangement.Start
                ) {
                    Box(
                        Modifier.fillMaxWidth(.88f)
                            .clip(RoundedCornerShape(15.dp))
                            .background(if (message.role == "user") Color(0xFF2A1A12) else SurfaceOne)
                            .border(1.dp, Line, RoundedCornerShape(15.dp))
                            .padding(13.dp)
                    ) {
                        Text(message.text, color = Paper, fontSize = 14.sp, lineHeight = 20.sp)
                    }
                }
            }
            if (sending) item {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    CircularProgressIndicator(modifier = Modifier.size(18.dp), color = Orange, strokeWidth = 2.dp)
                    Spacer(Modifier.width(9.dp))
                    Text(mentorName + " думает…", color = Muted, fontSize = 12.sp)
                }
            }
            error?.let { item { Text(it, color = Color(0xFFF87171), fontSize = 12.sp) } }
        }
        Row(
            Modifier.fillMaxWidth().background(SurfaceOne).padding(10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            OutlinedTextField(
                value = input,
                onValueChange = { input = it; error = null },
                modifier = Modifier.weight(1f),
                placeholder = { Text("Напиши " + mentorName + "…") },
                enabled = !sending,
                shape = RoundedCornerShape(15.dp),
                maxLines = 4
            )
            Spacer(Modifier.width(7.dp))
            IconButton(
                onClick = {
                    val text = input.trim()
                    if (text.isNotEmpty() && !sending && clientId.isNotBlank()) {
                        val targetMentor = selectedMentor
                        val priorHistory = messages.toList()
                        messages.add(ChatMessage("user", text))
                        val historyWithUser = messages.toList()
                        input = ""
                        sending = true
                        error = null
                        scope.launch {
                            saveMentorHistory(context, targetMentor, historyWithUser)
                            val result = askMentor(targetMentor, text, priorHistory, clientId, nickname)
                            if (result.isSuccess) {
                                messages.add(ChatMessage("assistant", result.getOrThrow()))
                            } else {
                                error = result.exceptionOrNull()?.message ?: "Не удалось связаться с " + mentorName + "."
                            }
                            saveMentorHistory(context, targetMentor, messages.toList())
                            sending = false
                        }
                    }
                },
                enabled = input.isNotBlank() && !sending && clientId.isNotBlank(),
                modifier = Modifier.size(48.dp).clip(CircleShape).background(Orange)
            ) {
                Icon(Icons.Filled.Send, contentDescription = "Отправить", tint = Ink)
            }
        }
    }
}

private fun readMentorHistory(raw: String, mentorId: String): List<ChatMessage> {
    return try {
        val history = JSONObject(raw).optJSONArray(mentorId) ?: return emptyList()
        (0 until history.length()).mapNotNull { index ->
            val item = history.optJSONObject(index) ?: return@mapNotNull null
            val role = item.optString("role")
            val text = item.optString("text")
            if ((role == "user" || role == "assistant") && text.isNotBlank()) ChatMessage(role, text) else null
        }
    } catch (_: Exception) {
        emptyList()
    }
}

private suspend fun saveMentorHistory(context: Context, mentorId: String, messages: List<ChatMessage>) {
    context.ascendDataStore.edit { prefs ->
        val root = try {
            JSONObject(prefs[MENTOR_CHAT_HISTORY_KEY] ?: "{}")
        } catch (_: Exception) {
            JSONObject()
        }
        val items = JSONArray()
        messages.takeLast(120).forEach { message ->
            items.put(
                JSONObject()
                    .put("role", message.role)
                    .put("text", message.text.take(4000))
            )
        }
        root.put(mentorId, items)
        prefs[MENTOR_CHAT_HISTORY_KEY] = root.toString()
    }
}

private suspend fun askMentor(
    mentorId: String,
    message: String,
    history: List<ChatMessage>,
    clientId: String,
    nickname: String
): Result<String> = withContext(Dispatchers.IO) {
    runCatching {
        require(mentorId in setOf("barrett", "chico", "sean")) { "Неизвестный наставник." }
        val connection = (URL("https://ascend3-five.vercel.app/api/" + mentorId + "/chat").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 15000
            readTimeout = 45000
            doOutput = true
            setRequestProperty("Content-Type", "application/json; charset=utf-8")
            setRequestProperty("Accept", "application/json")
            setRequestProperty("x-ascend-client", clientId)
        }
        try {
            val historyJson = JSONArray()
            history.takeLast(12).forEach { item ->
                historyJson.put(JSONObject().put("role", item.role).put("text", item.text.take(1000)))
            }
            val profile = JSONObject().put("nickname", nickname).put("goals", JSONArray())
            val body = JSONObject()
                .put("clientId", clientId)
                .put("lang", "ru")
                .put("message", message.take(1500))
                .put("profile", profile)
                .put("messages", historyJson)
                .put("activePlans", JSONArray())
                .put("cultureMode", "balanced")
                .put("routingMode", "auto")
            connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            val status = connection.responseCode
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val raw = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
            val json = JSONObject(raw)
            if (status !in 200..299 || !json.optBoolean("ok")) {
                val errorBody = json.optJSONObject("error")
                val msg = errorBody?.optString("message")?.takeIf { it.isNotBlank() }
                    ?: json.optString("message").takeIf { it.isNotBlank() }
                    ?: "Сервер ASCEND вернул ошибку HTTP " + status + "."
                throw IllegalStateException(msg)
            }
            json.getJSONObject("data").getString("reply")
        } finally {
            connection.disconnect()
        }
    }
}


private fun parseNativePlan(raw: String): NativePlan? {
    if (raw.isBlank()) return null
    return try {
        val root = JSONObject(raw)
        val daysJson = root.optJSONArray("days") ?: return null
        if (daysJson.length() != 30) return null
        val days = (0 until daysJson.length()).map { dayIndex ->
            val day = daysJson.getJSONObject(dayIndex)
            val dayNumber = day.optInt("dayNumber", dayIndex + 1)
            val taskJson = day.optJSONArray("tasks") ?: JSONArray()
            val tasks = (0 until taskJson.length()).map { taskIndex ->
                val task = taskJson.getJSONObject(taskIndex)
                NativePlanTask(
                    id = "day-" + dayNumber + "-task-" + (taskIndex + 1),
                    title = task.optString("title", "Задание"),
                    description = task.optString("description"),
                    instructions = task.optString("instructions"),
                    mentorId = task.optString("mentorId", "barrett"),
                    durationMinutes = task.optInt("estimatedDurationMinutes", 5).coerceAtLeast(1)
                )
            }
            NativePlanDay(
                dayNumber = dayNumber,
                title = day.optString("title", "День " + dayNumber),
                description = day.optString("description"),
                isRecovery = day.optBoolean("isRecovery"),
                tasks = tasks
            )
        }
        NativePlan(
            title = root.optString("title", "Персональный план ASCEND"),
            description = root.optString("description"),
            mainObjectives = root.optJSONArray("mainObjectives").asStringList(),
            focusAreas = root.optJSONArray("focusAreas").asStringList(),
            days = days
        )
    } catch (_: Exception) {
        null
    }
}

private suspend fun generateNativePlan(
    clientId: String,
    goalDescription: String,
    experienceLevel: String,
    dailyMinutes: Int,
    mentors: Set<String>
): Result<String> = withContext(Dispatchers.IO) {
    runCatching {
        val connection = (URL("https://ascend3-five.vercel.app/api/plan/generate").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 20000
            readTimeout = 120000
            doOutput = true
            setRequestProperty("Content-Type", "application/json; charset=utf-8")
            setRequestProperty("Accept", "application/json")
            setRequestProperty("x-ascend-client", clientId)
        }
        try {
            val mentorArray = JSONArray()
            mentors.forEach { mentorArray.put(it) }
            val preferences = JSONObject()
                .put("experienceLevel", experienceLevel)
                .put("dailyTimeMinutes", dailyMinutes.coerceIn(5, 240))
                .put("preferences", "")
                .put("currentRoutine", "")
                .put("limitations", "")
                .put("priorities", goalDescription.take(500))
            val body = JSONObject()
                .put("clientId", clientId)
                .put("lang", "ru")
                .put("cultureMode", "standard")
                .put("participatingMentorIds", mentorArray)
                .put("goalDescription", goalDescription.take(2500))
                .put("preferences", preferences)
                .put("images", JSONArray())
                .put("conversationContext", JSONArray())
                .put("mode", "new")
                .put("allowCloudflareFallback", false)
            connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            val status = connection.responseCode
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val raw = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
            val response = JSONObject(raw)
            if (status !in 200..299 || !response.optBoolean("ok")) {
                val apiError = response.optJSONObject("error")
                val message = apiError?.optString("message")?.takeIf { it.isNotBlank() }
                    ?: "Сервер ASCEND вернул ошибку HTTP " + status + "."
                throw IllegalStateException(message)
            }
            val plan = response.optJSONObject("data")?.optJSONObject("plan")
                ?: throw IllegalStateException("Сервер не вернул персональный план.")
            if (plan.optJSONArray("days")?.length() != 30) {
                throw IllegalStateException("Сервер вернул неполный план. Попробуй ещё раз.")
            }
            plan.toString()
        } finally {
            connection.disconnect()
        }
    }
}

@Composable
private fun PlanScreen(
    clientId: String,
    savedPlan: NativePlan?,
    completedTaskIds: Set<String>,
    onSavePlan: (String) -> Unit,
    onToggleTask: (String) -> Unit
) {
    val scope = rememberCoroutineScope()
    var goal by rememberSaveable { mutableStateOf("") }
    var experience by rememberSaveable { mutableStateOf("beginner") }
    var dailyMinutes by rememberSaveable { mutableStateOf("30") }
    var mentors by remember { mutableStateOf(setOf("barrett")) }
    var generating by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var expandedDay by rememberSaveable { mutableStateOf(1) }
    var confirmReplace by rememberSaveable { mutableStateOf(false) }

    fun beginGeneration() {
        if (goal.trim().length < 3) {
            error = "Опиши цель хотя бы в нескольких словах."
            return
        }
        if (mentors.isEmpty()) {
            error = "Выбери хотя бы одного наставника."
            return
        }
        val minutes = dailyMinutes.toIntOrNull()?.coerceIn(5, 240) ?: 30
        generating = true
        error = null
        scope.launch {
            val result = generateNativePlan(clientId, goal.trim(), experience, minutes, mentors)
            if (result.isSuccess) {
                onSavePlan(result.getOrThrow())
                expandedDay = 1
            } else {
                error = result.exceptionOrNull()?.message ?: "Не удалось создать план."
            }
            generating = false
        }
    }

    if (confirmReplace) {
        AlertDialog(
            onDismissRequest = { confirmReplace = false },
            title = { Text("Заменить текущий план?") },
            text = { Text("Новый план заменит сохранённый план на этом устройстве.") },
            confirmButton = {
                TextButton(onClick = { confirmReplace = false; beginGeneration() }) {
                    Text("Создать новый")
                }
            },
            dismissButton = {
                TextButton(onClick = { confirmReplace = false }) {
                    Text("Отмена")
                }
            }
        )
    }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp)) {
        ScreenTitle("Твой 30-дневный план", "Персональная программа от AI-наставников")
        Spacer(Modifier.height(16.dp))
        Panel {
            Text("ТВОЯ ЦЕЛЬ", color = Orange, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.2.sp)
            Spacer(Modifier.height(7.dp))
            OutlinedTextField(
                value = goal,
                onValueChange = { goal = it.take(2500); error = null },
                modifier = Modifier.fillMaxWidth(),
                placeholder = { Text("Например: улучшить осанку, уход за кожей и ежедневную дисциплину") },
                maxLines = 4
            )
            Spacer(Modifier.height(12.dp))
            Text("УРОВЕНЬ", color = Muted, fontSize = 10.sp, fontWeight = FontWeight.Bold)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                listOf("beginner" to "Начинающий", "intermediate" to "Средний", "advanced" to "Продвинутый").forEach { option ->
                    Button(
                        onClick = { experience = option.first },
                        modifier = Modifier.weight(1f),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = if (experience == option.first) Orange else SurfaceTwo,
                            contentColor = if (experience == option.first) Ink else Paper
                        )
                    ) {
                        Text(option.second, fontSize = 10.sp, maxLines = 1)
                    }
                }
            }
            Spacer(Modifier.height(10.dp))
            OutlinedTextField(
                value = dailyMinutes,
                onValueChange = { dailyMinutes = it.filter(Char::isDigit).take(3) },
                modifier = Modifier.fillMaxWidth(),
                label = { Text("Сколько минут в день?") },
                singleLine = true
            )
            Spacer(Modifier.height(12.dp))
            Text("НАСТАВНИКИ", color = Muted, fontSize = 10.sp, fontWeight = FontWeight.Bold)
            Row(horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                listOf("barrett" to "Barrett", "chico" to "Chico", "sean" to "Sean").forEach { option ->
                    val selected = option.first in mentors
                    Button(
                        onClick = {
                            mentors = if (selected && mentors.size > 1) mentors - option.first else mentors + option.first
                        },
                        modifier = Modifier.weight(1f),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = if (selected) Orange else SurfaceTwo,
                            contentColor = if (selected) Ink else Paper
                        )
                    ) {
                        Text(option.second, fontSize = 11.sp)
                    }
                }
            }
            Spacer(Modifier.height(8.dp))
            Text("Запрос отправляется на защищённый сервер ASCEND. Создание плана расходует AI-кредиты.", color = Muted, fontSize = 10.sp, lineHeight = 14.sp)
        }
        Spacer(Modifier.height(10.dp))
        Button(
            onClick = { if (savedPlan == null) beginGeneration() else confirmReplace = true },
            enabled = !generating && clientId.isNotBlank() && goal.trim().length >= 3,
            modifier = Modifier.fillMaxWidth(),
            colors = ButtonDefaults.buttonColors(containerColor = Orange, contentColor = Ink),
            shape = RoundedCornerShape(12.dp)
        ) {
            if (generating) {
                CircularProgressIndicator(modifier = Modifier.size(18.dp), color = Ink, strokeWidth = 2.dp)
                Spacer(Modifier.width(8.dp))
                Text("Составляем твой план…", fontWeight = FontWeight.Bold)
            } else {
                Text(if (savedPlan == null) "Создать 30-дневный план" else "Создать новый план", fontWeight = FontWeight.Bold)
            }
        }
        error?.let {
            Spacer(Modifier.height(8.dp))
            Text(it, color = Color(0xFFF87171), fontSize = 12.sp)
        }

        if (savedPlan != null) {
            Spacer(Modifier.height(20.dp))
            val totalTasks = savedPlan.days.sumOf { it.tasks.size }
            val doneTasks = savedPlan.days.sumOf { day -> day.tasks.count { it.id in completedTaskIds } }
            val percent = if (totalTasks == 0) 0 else (doneTasks * 100 / totalTasks)
            Panel {
                Text(savedPlan.title, color = Paper, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                Spacer(Modifier.height(5.dp))
                Text(savedPlan.description, color = Muted, fontSize = 13.sp, lineHeight = 18.sp)
                Spacer(Modifier.height(10.dp))
                Text("Выполнено " + doneTasks + " из " + totalTasks + " заданий • " + percent + "%", color = Orange, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                savedPlan.mainObjectives.take(4).forEach { objective ->
                    Text("• " + objective, color = Paper, fontSize = 12.sp)
                }
                if (savedPlan.focusAreas.isNotEmpty()) {
                    Spacer(Modifier.height(4.dp))
                    Text("Фокус: " + savedPlan.focusAreas.joinToString(", "), color = Muted, fontSize = 11.sp)
                }
            }
            Spacer(Modifier.height(12.dp))
            Text("ПРОГРАММА НА 30 ДНЕЙ", color = Orange, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.2.sp)
            savedPlan.days.forEach { day ->
                Spacer(Modifier.height(8.dp))
                val dayDone = day.tasks.count { it.id in completedTaskIds }
                Panel(modifier = Modifier.clickable {
                    expandedDay = if (expandedDay == day.dayNumber) 0 else day.dayNumber
                }) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text("ДЕНЬ " + day.dayNumber + " • " + day.title, color = Paper, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                            Text(day.description, color = Muted, fontSize = 11.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                        }
                        Text(dayDone.toString() + "/" + day.tasks.size, color = Orange, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    }
                }
                if (expandedDay == day.dayNumber) {
                    if (day.isRecovery && day.tasks.isEmpty()) {
                        Text("День восстановления", color = Muted, fontSize = 12.sp, modifier = Modifier.padding(start = 12.dp, top = 7.dp))
                    }
                    day.tasks.forEach { task ->
                        val done = task.id in completedTaskIds
                        Row(
                            Modifier.fillMaxWidth().clickable { onToggleTask(task.id) }.padding(start = 10.dp, end = 5.dp, top = 9.dp, bottom = 9.dp),
                            verticalAlignment = Alignment.Top
                        ) {
                            Text(if (done) "✓" else "○", color = if (done) Green else Muted, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                            Spacer(Modifier.width(10.dp))
                            Column(Modifier.weight(1f)) {
                                Text(task.title, color = if (done) Muted else Paper, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                Text(task.description, color = Muted, fontSize = 11.sp, lineHeight = 15.sp)
                                if (task.instructions.isNotBlank()) {
                                    Text(task.instructions, color = Muted, fontSize = 10.sp, lineHeight = 14.sp)
                                }
                            }
                            Spacer(Modifier.width(6.dp))
                            Text(task.durationMinutes.toString() + " мин", color = Muted, fontSize = 10.sp)
                        }
                        HorizontalDivider(color = Line)
                    }
                }
            }
        } else {
            Spacer(Modifier.height(14.dp))
            Panel {
                Text("Пока нет активного плана", color = Paper, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                Text("Опиши цель, выбери наставников и время на день. ASCEND создаст программу из 30 последовательных дней.", color = Muted, fontSize = 12.sp, lineHeight = 18.sp)
            }
        }
    }
}

@Composable
private fun ProgressScreen(xp: Int, level: Int, taskTotal: Int, done: Int) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp)) {
        ScreenTitle("Твой прогресс", "Данные, сохранённые на этом устройстве")
        Spacer(Modifier.height(18.dp))
        LevelCard(level, xp, levelInfo(xp).second)
        Spacer(Modifier.height(14.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            StatCard("ЗАДАНИЯ СЕГОДНЯ", "$done / $taskTotal", Modifier.weight(1f))
            StatCard("ОПЫТ", "$xp XP", Modifier.weight(1f))
        }
        Spacer(Modifier.height(14.dp))
        Panel {
            Text("Локальный прогресс", color = Paper, fontWeight = FontWeight.SemiBold, fontSize = 16.sp)
            Spacer(Modifier.height(5.dp))
            Text("Это начало нативной версии. Здесь будут история активности, серия, достижения, фотографии и статистика после переноса соответствующих функций.", color = Muted, fontSize = 13.sp, lineHeight = 19.sp)
        }
    }
}

@Composable
private fun ProfileScreen(nickname: String, xp: Int, onSaveNickname: (String) -> Unit) {
    var editingName by rememberSaveable(nickname) { mutableStateOf(nickname) }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp)) {
        ScreenTitle("Профиль", "Твои данные ASCEND")
        Spacer(Modifier.height(20.dp))
        Panel {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(58.dp).clip(CircleShape).background(SurfaceTwo).border(1.dp, Line, CircleShape), contentAlignment = Alignment.Center) {
                    Text(nickname.take(1).uppercase(), color = Orange, fontSize = 24.sp, fontWeight = FontWeight.Bold)
                }
                Spacer(Modifier.width(14.dp))
                Column {
                    Text(nickname, color = Paper, fontWeight = FontWeight.Bold, fontSize = 19.sp)
                    Text("Участник ASCEND", color = Muted, fontSize = 12.sp)
                }
            }
            Spacer(Modifier.height(17.dp))
            OutlinedTextField(value = editingName, onValueChange = { editingName = it.take(32) }, modifier = Modifier.fillMaxWidth(), label = { Text("Имя") }, singleLine = true)
            Spacer(Modifier.height(8.dp))
            PrimaryButton("Сохранить имя") { onSaveNickname(editingName) }
        }
        Spacer(Modifier.height(12.dp))
        StatCard("ТЕКУЩИЙ ОПЫТ", "$xp XP", Modifier.fillMaxWidth())
        Spacer(Modifier.height(12.dp))
        Panel {
            Text("О приложении", color = Paper, fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.height(4.dp))
            Text("ASCEND Native • первая нативная версия", color = Muted, fontSize = 12.sp)
            Text("AI-запросы обрабатываются сервером ASCEND. Секретные API-ключи находятся только на сервере.", color = Muted, fontSize = 12.sp)
        }
    }
}

@Composable
private fun ScreenTitle(title: String, subtitle: String) {
    Column {
        Text(title, color = Paper, fontSize = 27.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(3.dp))
        Text(subtitle, color = Muted, fontSize = 11.sp)
    }
}

@Composable
private fun SectionTitle(title: String, subtitle: String) {
    Column {
        Text(title, color = Orange, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.2.sp)
        Text(subtitle, color = Muted, fontSize = 11.sp)
    }
}

@Composable
private fun StatCard(label: String, value: String, modifier: Modifier = Modifier) {
    Panel(modifier) {
        Text(label, color = Muted, fontSize = 9.sp, letterSpacing = 1.sp)
        Spacer(Modifier.height(6.dp))
        Text(value, color = Paper, fontSize = 22.sp, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun Panel(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Column(
        modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(SurfaceOne).border(1.dp, Line, RoundedCornerShape(18.dp)).padding(16.dp),
        content = content
    )
}

@Composable
private fun PrimaryButton(label: String, onClick: () -> Unit) {
    Button(onClick = onClick, colors = ButtonDefaults.buttonColors(containerColor = Orange, contentColor = Ink), shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()) {
        Text(label, fontWeight = FontWeight.Bold)
    }
}
