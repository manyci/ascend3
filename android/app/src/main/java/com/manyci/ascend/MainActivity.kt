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
    HOME("Главная"), GUIDES("Гайды"), CHAT("Чат"), PROGRESS("Прогресс"), PROFILE("Профиль")
}

private data class ChatMessage(val role: String, val text: String)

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
    val messages = remember { mutableStateListOf<ChatMessage>() }
    var input by rememberSaveable { mutableStateOf("") }
    var sending by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    Column(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 15.dp)) {
            ScreenTitle("Наставник Barrett", "Персональные рекомендации ASCEND")
            Text("Сообщения отправляются на защищённый сервер ASCEND и AI-провайдеру для ответа.", color = Muted, fontSize = 10.sp)
        }
        HorizontalDivider(color = Line)
        LazyColumn(Modifier.weight(1f).fillMaxWidth().padding(horizontal = 15.dp), verticalArrangement = Arrangement.spacedBy(10.dp), reverseLayout = false) {
            if (messages.isEmpty()) {
                item {
                    Panel {
                        Text("Привет. Я Barrett.", color = Orange, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                        Text("Расскажи, над чем хочешь работать — разберём цель и составим реалистичный следующий шаг.", color = Paper, fontSize = 14.sp)
                    }
                }
            }
            items(messages) { message ->
                Row(Modifier.fillMaxWidth(), horizontalArrangement = if (message.role == "user") Arrangement.End else Arrangement.Start) {
                    Box(Modifier.fillMaxWidth(.88f).clip(RoundedCornerShape(15.dp)).background(if (message.role == "user") Color(0xFF2A1A12) else SurfaceOne).border(1.dp, Line, RoundedCornerShape(15.dp)).padding(13.dp)) {
                        Text(message.text, color = Paper, fontSize = 14.sp, lineHeight = 20.sp)
                    }
                }
            }
            if (sending) item {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    CircularProgressIndicator(modifier = Modifier.size(18.dp), color = Orange, strokeWidth = 2.dp)
                    Spacer(Modifier.width(9.dp))
                    Text("Barrett думает…", color = Muted, fontSize = 12.sp)
                }
            }
            error?.let { item { Text(it, color = Color(0xFFF87171), fontSize = 12.sp) } }
        }
        Row(Modifier.fillMaxWidth().background(SurfaceOne).padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(
                value = input,
                onValueChange = { input = it; error = null },
                modifier = Modifier.weight(1f),
                placeholder = { Text("Напиши сообщение…") },
                enabled = !sending,
                shape = RoundedCornerShape(15.dp),
                maxLines = 4
            )
            Spacer(Modifier.width(7.dp))
            IconButton(
                onClick = {
                    val text = input.trim()
                    if (text.isNotEmpty() && !sending) {
                        val history = messages.toList()
                        messages.add(ChatMessage("user", text))
                        input = ""
                        sending = true
                        error = null
                        scope.launch {
                            val result = askBarrett(text, history, clientId, nickname)
                            if (result.isSuccess) {
                                messages.add(ChatMessage("assistant", result.getOrThrow()))
                            } else {
                                error = result.exceptionOrNull()?.message ?: "Не удалось связаться с Barrett."
                            }
                            sending = false
                        }
                    }
                },
                enabled = input.isNotBlank() && !sending,
                modifier = Modifier.size(48.dp).clip(CircleShape).background(Orange)
            ) {
                Icon(Icons.Filled.Send, contentDescription = "Отправить", tint = Ink)
            }
        }
    }
}

private suspend fun askBarrett(message: String, history: List<ChatMessage>, clientId: String, nickname: String): Result<String> = withContext(Dispatchers.IO) {
    runCatching {
        val connection = (URL("https://ascend3-five.vercel.app/api/barrett/chat").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 15000
            readTimeout = 35000
            doOutput = true
            setRequestProperty("Content-Type", "application/json; charset=utf-8")
            setRequestProperty("Accept", "application/json")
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
            connection.setRequestProperty("x-ascend-client", clientId)
            connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            val status = connection.responseCode
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val raw = stream.bufferedReader().use { it.readText() }
            val json = JSONObject(raw)
            if (status !in 200..299 || !json.optBoolean("ok")) {
                val errorBody = json.optJSONObject("error")
                val msg = errorBody?.optString("message")?.takeIf { !it.isNullOrBlank() }
                    ?: json.optString("message").takeIf { !it.isNullOrBlank() }
                    ?: "Сервер ASCEND вернул ошибку HTTP $status."
                throw IllegalStateException(msg)
            }
            json.getJSONObject("data").getString("reply")
        } finally {
            connection.disconnect()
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
private fun Panel(modifier: Modifier = Modifier, content: @Composable Column.() -> Unit) {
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
