package com.manyci.ascend

import android.content.Context
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.core.stringSetPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.first
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.Random
import java.util.UUID

internal val Context.ascendDataStore by preferencesDataStore(name = "ascend_r10")

internal data class GuideCategory(val id: String, val label: String, val code: String)
internal data class Guide(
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
internal data class HabitTask(val id: String, val title: String, val category: String, val xp: Int)
internal data class GuideCatalog(
    val categories: List<GuideCategory>,
    val guides: List<Guide>,
    val tasks: List<HabitTask>
)

internal data class DailyTask(
    val id: String,
    val title: String,
    val category: String,
    val xp: Int,
    val isGuide: Boolean,
    val guideId: String? = null,
    val done: Boolean = false
)

internal data class HistoryItem(
    val id: String,
    val title: String,
    val type: String,
    val xp: Int,
    val timestamp: Long,
    val date: String = "",
    val ref: String = ""
)

internal data class ProgressPhoto(
    val id: String,
    val timestamp: Long,
    val label: String,
    val note: String,
    val fullName: String,
    val thumbName: String
)

internal data class ChatMessage(
    val id: String,
    val role: String,
    val text: String,
    val sender: String,
    val timestamp: Long,
    val status: String = "sent",
    val hasAttachment: Boolean = false,
    val replyToId: String? = null,
    val followUps: List<String> = emptyList(),
    val emotion: String = "neutral",
    val error: String? = null,
    val autonomous: Boolean = false,
    val failedTargets: List<String> = emptyList()
)

internal data class ChatAutonomousConfig(
    val frequency: String = "normal",
    val allowInitiative: Boolean = true,
    val lastAt: Long = 0L,
    val lastTopic: String = ""
) {
    val enabled: Boolean get() = frequency != "off" && allowInitiative
}

internal data class AppSnapshot(
    val xp: Int = 0,
    val nickname: String = "Ascender",
    val streak: Int = 0,
    val bestStreak: Int = 0,
    val statsTasks: Int = 0,
    val statsGuides: Int = 0,
    val statsPerfect: Int = 0,
    val statsPhotos: Int = 0,
    val dailyTasks: List<DailyTask> = emptyList(),
    val studied: Set<String> = emptySet(),
    val studiedCategories: Set<String> = emptySet(),
    val favorites: Set<String> = emptySet(),
    val achievements: Map<String, Long> = emptyMap(),
    val practiceStats: Map<String, PracticeStats> = emptyMap(),
    val practiceResume: PracticeResume? = null,
    val history: List<HistoryItem> = emptyList(),
    val photos: List<ProgressPhoto> = emptyList(),
    val streakLastDate: String? = null,
    val dailyDate: String = "",
    val dailyPerfectPaid: Boolean = false,
    val chatJson: String = "{}",
    val groupsJson: String = "{}",
    val autonomousJson: String = "{}",
    val planJson: String = "",
    val pendingPlanProposalJson: String = "",
    val planDone: Set<String> = emptySet(),
    val theme: String = "dark",
    val language: String = "ru",
    val progressionMode: String = "standard",
    val mentorSettingsJson: String = AscendStore.DEFAULT_MENTOR_SETTINGS_JSON,
    val grain: Boolean = true,
    val reduceMotion: Boolean = false,
    val blurPhotos: Boolean = true,
    val cloudflareFallback: Boolean = false,
    val sharedMemory: Boolean = true,
    val clientId: String = "",
    val notificationsEnabled: Boolean = false,
    val notificationTime: String = "20:00"
) {
    val completedToday: Int get() = dailyTasks.count { it.done }
    val totalToday: Int get() = dailyTasks.size
}


internal data class PracticeStep(
    val title: String, val kind: String, val sets: Int, val repsTarget: Int, val sec: Int,
    val demo: String, val rigId: String?, val views: List<String>, val phases: List<String>,
    val reps: String, val cue: String
)
internal data class PracticeRoutine(val mode: String, val steps: List<PracticeStep>, val totalSeconds: Int)
internal data class PracticeStats(val count: Int = 0, val totalSeconds: Int = 0, val lastAt: Long = 0L)
internal data class PracticeResume(
    val guideId: String, val step: Int, val remaining: Int, val elapsedSeconds: Int,
    val repSet: Int = 1, val repCount: Int = 0, val view: String = "front",
    val phase: Int = -1, val paused: Boolean = true
)

internal data class R10Achievement(
    val id: String,
    val name: String,
    val description: String,
    val icon: String,
    val goal: Int,
    val key: String
)

internal val R10_ACHIEVEMENTS = listOf(
    R10Achievement("a-first", "FIRST MOVE", "Выполни первое задание.", "⚡", 1, "tasks"),
    R10Achievement("a-xp100", "100 CLUB", "Получи 100 XP.", "⭐", 100, "xp"),
    R10Achievement("a-xp1000", "GRINDER", "Получи 1 000 XP.", "✨", 1000, "xp"),
    R10Achievement("a-s3", "THREE IN A ROW", "Достигни серии из 3 дней.", "🔥", 3, "streakBest"),
    R10Achievement("a-s7", "WEEK ONE", "Достигни серии из 7 дней.", "👑", 7, "streakBest"),
    R10Achievement("a-s30", "IRON HABIT", "Достигни серии из 30 дней.", "🏆", 30, "streakBest"),
    R10Achievement("a-g1", "STUDENT", "Изучи первый гайд.", "📘", 1, "guides"),
    R10Achievement("a-g10", "SCHOLAR", "Изучи 10 гайдов.", "📚", 10, "guides"),
    R10Achievement("a-t30", "WORKHORSE", "Выполни 30 заданий.", "🏋️", 30, "tasks"),
    R10Achievement("a-t100", "RELENTLESS", "Выполни 100 заданий.", "💪", 100, "tasks"),
    R10Achievement("a-perfect", "PERFECT DAY", "Выполни все ежедневные задания за день.", "✅", 1, "perfect"),
    R10Achievement("a-l5", "LEVEL 5", "Достигни 5 уровня.", "🎖️", 5, "level"),
    R10Achievement("a-l10", "LEVEL 10", "Достигни 10 уровня.", "🏆", 10, "level"),
    R10Achievement("a-photo", "DOCUMENTED", "Добавь первое фото прогресса.", "📷", 1, "photos"),
    R10Achievement("a-fav5", "CURATOR", "Сохрани 5 гайдов в избранное.", "⭐", 5, "favorites"),
    R10Achievement("a-cats", "ALL ROUNDER", "Изучи гайд в каждой из 7 категорий.", "▦", 7, "cats")
)

internal val R10_HISTORICAL_ACHIEVEMENTS = setOf("a-g1", "a-g10", "a-cats", "a-photo", "a-fav5")

internal object AscendStore {
    const val DEFAULT_MENTOR_SETTINGS_JSON = """{"barrett":{"directness":75,"humor":55,"detail":65,"strictness":70},"chico":{"sociability":80,"humor":75,"creativity":80,"detail":60},"sean":{"poise":80,"humor":60,"styleFocus":85,"detail":65}}"""
    private val XP = intPreferencesKey("xp")
    private val NICKNAME = stringPreferencesKey("nickname")
    private val STREAK = intPreferencesKey("streak_current")
    private val BEST_STREAK = intPreferencesKey("streak_best")
    private val LAST_STREAK_DATE = stringPreferencesKey("streak_last_date")
    private val STATS_TASKS = intPreferencesKey("stats_tasks")
    private val STATS_GUIDES = intPreferencesKey("stats_guides")
    private val STATS_PERFECT = intPreferencesKey("stats_perfect")
    private val STATS_PHOTOS = intPreferencesKey("stats_photos")
    private val DAILY_DATE = stringPreferencesKey("daily_date")
    private val DAILY_IDS = stringPreferencesKey("daily_ids_json")
    private val DAILY_DONE = stringSetPreferencesKey("daily_done")
    private val PERFECT_PAID = booleanPreferencesKey("perfect_paid")
    private val DAILY_STREAK_BEFORE = stringPreferencesKey("daily_streak_before_json")
    private val STUDIED = stringSetPreferencesKey("studied_guides")
    private val STUDIED_CATEGORIES = stringSetPreferencesKey("studied_categories")
    private val FAVORITES = stringSetPreferencesKey("favorite_guides")
    private val ACHIEVEMENTS = stringPreferencesKey("achievements_json")
    private val PRACTICE_STATS = stringPreferencesKey("practice_stats_json")
    private val PRACTICE_RESUME = stringPreferencesKey("practice_resume_json")
    private val HISTORY = stringPreferencesKey("progress_history_json")
    private val PHOTOS = stringPreferencesKey("progress_photos_json")
    private val CHATS = stringPreferencesKey("chat_threads_json")
    private val GROUPS = stringPreferencesKey("chat_groups_json")
    private val AUTONOMOUS = stringPreferencesKey("chat_autonomous_json")
    private val PLAN = stringPreferencesKey("personal_plan_json")
    private val PLAN_PROPOSAL = stringPreferencesKey("personal_plan_proposal_json")
    private val PLAN_DONE = stringSetPreferencesKey("personal_plan_done")
    private val THEME = stringPreferencesKey("theme")
    private val LANGUAGE = stringPreferencesKey("language")
    private val PROGRESSION_MODE = stringPreferencesKey("progression_mode")
    private val MENTOR_SETTINGS = stringPreferencesKey("mentor_settings_json")
    private val GRAIN = booleanPreferencesKey("grain")
    private val REDUCE_MOTION = booleanPreferencesKey("reduce_motion")
    private val BLUR_PHOTOS = booleanPreferencesKey("blur_photos")
    private val CF_FALLBACK = booleanPreferencesKey("cloudflare_fallback")
    private val SHARED_MEMORY = booleanPreferencesKey("shared_memory")
    private val CLIENT_ID = stringPreferencesKey("client_id")
    private val NOTIFICATIONS_ENABLED = booleanPreferencesKey("notifications_enabled")
    private val NOTIFICATION_TIME = stringPreferencesKey("notification_time")

    fun observe(context: Context, catalog: GuideCatalog): Flow<AppSnapshot> =
        context.ascendDataStore.data.map { it.toSnapshot(catalog) }

    fun loadCatalog(context: Context): GuideCatalog {
        val root = context.assets.open("guide_catalog.json").bufferedReader().use { JSONObject(it.readText()) }
        val categoryJson = root.optJSONArray("categories") ?: JSONArray()
        val guideJson = root.optJSONArray("guides") ?: JSONArray()
        val taskJson = root.optJSONArray("tasks") ?: JSONArray()
        val categories = (0 until categoryJson.length()).mapNotNull { i ->
            categoryJson.optJSONObject(i)?.let {
                GuideCategory(it.optString("id"), it.optString("label"), it.optString("code"))
            }
        }
        val guides = (0 until guideJson.length()).mapNotNull { i ->
            guideJson.optJSONObject(i)?.let { item ->
                Guide(
                    id = item.optString("id"),
                    category = item.optString("category"),
                    title = item.optString("title"),
                    description = item.optString("description"),
                    improves = item.optString("improves"),
                    mechanism = item.optString("mechanism"),
                    steps = item.optJSONArray("steps").asStringList(),
                    frequency = item.optString("frequency"),
                    timeline = item.optString("timeline"),
                    risks = item.optString("risks"),
                    evidence = item.optString("evidence"),
                    effectiveness = item.optInt("effectiveness", 1)
                )
            }
        }
        val tasks = (0 until taskJson.length()).mapNotNull { i ->
            taskJson.optJSONObject(i)?.let {
                HabitTask(
                    id = it.optString("id"),
                    title = it.optString("title"),
                    category = it.optString("category"),
                    xp = it.optInt("xp", 10)
                )
            }
        }
        return GuideCatalog(categories, guides, tasks)
    }

    fun loadPracticeRoutine(context: Context, guideId: String): PracticeRoutine? {
        return try {
            val root = JSONObject(context.assets.open("practice_catalog.json").bufferedReader().use { it.readText() })
            val item = root.optJSONObject(guideId) ?: return null
            val array = item.optJSONArray("steps") ?: JSONArray()
            val steps = (0 until array.length()).mapNotNull { i ->
                val step = array.optJSONObject(i) ?: return@mapNotNull null
                val rig = step.optJSONObject("rig")
                val viewsArray = rig?.optJSONArray("views")
                PracticeStep(
                    title = step.optString("title"),
                    kind = step.optString("kind", "hold"),
                    sets = step.optInt("sets", 1).coerceAtLeast(1),
                    repsTarget = step.optInt("repsTarget", 0).coerceAtLeast(0),
                    sec = step.optInt("sec", 0).coerceAtLeast(0),
                    demo = step.optString("demo", "box-breath"),
                    rigId = rig?.optString("id")?.takeIf(String::isNotBlank),
                    views = if (viewsArray == null) listOf("front") else (0 until viewsArray.length()).map { viewsArray.optString(it) },
                    phases = step.optJSONArray("phases").asStringList(),
                    reps = step.optString("reps"),
                    cue = step.optString("cue")
                )
            }
            PracticeRoutine(item.optString("mode"), steps, steps.sumOf { it.sec })
        } catch (_: Exception) { null }
    }

    private fun JSONArray?.asStringList(): List<String> {
        if (this == null) return emptyList()
        return (0 until length()).mapNotNull { optString(it).takeIf(String::isNotBlank) }
    }

    private fun Preferences.toSnapshot(catalog: GuideCatalog): AppSnapshot {
        val studied = this[STUDIED] ?: emptySet()
        val done = this[DAILY_DONE] ?: emptySet()
        val ids = try {
            val a = JSONArray(this[DAILY_IDS] ?: "[]")
            (0 until a.length()).map { a.optString(it) }
        } catch (_: Exception) { emptyList() }
        val daily = ids.mapNotNull { id ->
            if (id.startsWith("guide:")) {
                val guideId = id.removePrefix("guide:")
                val guide = catalog.guides.firstOrNull { it.id == guideId } ?: return@mapNotNull null
                DailyTask(id, guide.title, guide.category, 0, true, guideId, id in done)
            } else {
                val task = catalog.tasks.firstOrNull { it.id == id } ?: return@mapNotNull null
                DailyTask(id, task.title, task.category, task.xp, false, null, id in done)
            }
        }
        val studiedCategories = this[STUDIED_CATEGORIES]
            ?: catalog.guides.filter { it.id in studied }.map { it.category }.toSet()
        return AppSnapshot(
            xp = this[XP] ?: 0,
            nickname = this[NICKNAME] ?: "Ascender",
            streak = this[STREAK] ?: 0,
            bestStreak = this[BEST_STREAK] ?: 0,
            streakLastDate = this[LAST_STREAK_DATE],
            dailyDate = this[DAILY_DATE] ?: "",
            dailyPerfectPaid = this[PERFECT_PAID] ?: false,
            statsTasks = this[STATS_TASKS] ?: 0,
            statsGuides = this[STATS_GUIDES] ?: 0,
            statsPerfect = this[STATS_PERFECT] ?: 0,
            statsPhotos = this[STATS_PHOTOS] ?: 0,
            dailyTasks = daily,
            studied = studied,
            studiedCategories = studiedCategories,
            favorites = this[FAVORITES] ?: emptySet(),
            achievements = parseAchievements(this[ACHIEVEMENTS] ?: "{}"),
            practiceStats = parsePracticeStats(this[PRACTICE_STATS] ?: "{}"),
            practiceResume = parsePracticeResume(this[PRACTICE_RESUME] ?: ""),
            history = parseHistory(this[HISTORY] ?: "[]"),
            photos = parsePhotos(this[PHOTOS] ?: "[]"),
            chatJson = this[CHATS] ?: "{}",
            groupsJson = this[GROUPS] ?: "{}",
            autonomousJson = this[AUTONOMOUS] ?: "{}",
            planJson = this[PLAN] ?: "",
            pendingPlanProposalJson = this[PLAN_PROPOSAL] ?: "",
            planDone = this[PLAN_DONE] ?: emptySet(),
            theme = this[THEME] ?: "dark",
            language = this[LANGUAGE] ?: "ru",
            progressionMode = this[PROGRESSION_MODE]?.takeIf { it == "looksmaxxing" } ?: "standard",
            mentorSettingsJson = normalizeMentorSettings(this[MENTOR_SETTINGS] ?: DEFAULT_MENTOR_SETTINGS_JSON).toString(),
            grain = this[GRAIN] ?: true,
            reduceMotion = this[REDUCE_MOTION] ?: false,
            blurPhotos = this[BLUR_PHOTOS] ?: true,
            cloudflareFallback = this[CF_FALLBACK] ?: false,
            sharedMemory = this[SHARED_MEMORY] ?: true,
            clientId = this[CLIENT_ID] ?: "",
            notificationsEnabled = this[NOTIFICATIONS_ENABLED] ?: false,
            notificationTime = this[NOTIFICATION_TIME]?.takeIf { it.matches(Regex("^(?:[01]\\d|2[0-3]):[0-5]\\d$")) } ?: "20:00"
        )
    }

    private fun parsePracticeStats(raw: String): Map<String, PracticeStats> = try {
        val root = JSONObject(raw)
        val output = mutableMapOf<String, PracticeStats>()
        val keys = root.keys()
        while (keys.hasNext()) {
            val id = keys.next()
            val item = root.optJSONObject(id) ?: continue
            output[id] = PracticeStats(
                item.optInt("count", 0).coerceAtLeast(0),
                item.optInt("totalSeconds", item.optInt("totalSec", 0)).coerceAtLeast(0),
                item.optLong("lastAt", 0L).coerceAtLeast(0L)
            )
        }
        output
    } catch (_: Exception) { emptyMap() }

    private fun parsePracticeResume(raw: String): PracticeResume? = try {
        if (raw.isBlank()) null else JSONObject(raw).let { item ->
            val id = item.optString("guideId")
            if (id.isBlank()) null else PracticeResume(
                guideId = id,
                step = item.optInt("step", 0).coerceAtLeast(0),
                remaining = item.optInt("remaining", 0).coerceAtLeast(0),
                elapsedSeconds = item.optInt("elapsedSeconds", item.optInt("elapsed", 0)).coerceAtLeast(0),
                repSet = item.optInt("repSet", 1).coerceAtLeast(1),
                repCount = item.optInt("repCount", 0).coerceAtLeast(0),
                view = item.optString("view", "front"),
                phase = item.optInt("phase", -1),
                paused = item.optBoolean("paused", true)
            )
        }
    } catch (_: Exception) { null }

    private fun practiceResumeJson(resume: PracticeResume): JSONObject = JSONObject()
        .put("guideId", resume.guideId).put("step", resume.step).put("remaining", resume.remaining)
        .put("elapsedSeconds", resume.elapsedSeconds).put("repSet", resume.repSet).put("repCount", resume.repCount)
        .put("view", resume.view).put("phase", resume.phase).put("paused", resume.paused)

    private fun parseAchievements(raw: String): Map<String, Long> = try {
        val source = JSONObject(raw)
        val output = mutableMapOf<String, Long>()
        val keys = source.keys()
        while (keys.hasNext()) {
            val id = keys.next()
            val value = source.opt(id)
            val timestamp = when (value) {
                is Number -> value.toLong()
                is Boolean -> if (value) 1L else 0L
                is String -> value.toLongOrNull() ?: if (value.isNotBlank()) 1L else 0L
                else -> 0L
            }
            if (timestamp > 0) output[id] = timestamp
        }
        output
    } catch (_: Exception) { emptyMap() }

    private fun serializeAchievements(values: Map<String, Long>): String =
        JSONObject().apply { values.forEach { (id, timestamp) -> put(id, timestamp) } }.toString()

    private fun levelForXp(xp: Int): Int {
        fun xpToReach(level: Int): Double {
            val n = level - 1
            return 100.0 * n + 12.5 * n * (n - 1)
        }
        var level = 1
        while (level < 500 && xpToReach(level + 1) <= xp.toDouble()) level++
        return level
    }

    private fun achievementValue(p: androidx.datastore.preferences.core.MutablePreferences, key: String): Int =
        when (key) {
            "xp" -> p[XP] ?: 0
            "level" -> levelForXp(p[XP] ?: 0)
            "streakBest" -> p[BEST_STREAK] ?: 0
            "tasks" -> p[STATS_TASKS] ?: 0
            "guides" -> p[STATS_GUIDES] ?: 0
            "perfect" -> p[STATS_PERFECT] ?: 0
            "photos" -> p[STATS_PHOTOS] ?: 0
            "favorites" -> (p[FAVORITES] ?: emptySet()).size
            "cats" -> (p[STUDIED_CATEGORIES] ?: emptySet()).size
            else -> 0
        }

    private fun checkAchievementUnlocks(p: androidx.datastore.preferences.core.MutablePreferences) {
        val unlocked = parseAchievements(p[ACHIEVEMENTS] ?: "{}").toMutableMap()
        R10_ACHIEVEMENTS.forEach { achievement ->
            if (achievement.id !in unlocked && achievementValue(p, achievement.key) >= achievement.goal) {
                unlocked[achievement.id] = System.currentTimeMillis()
            }
        }
        p[ACHIEVEMENTS] = serializeAchievements(unlocked)
    }

    private fun reconcileAchievementUnlocks(p: androidx.datastore.preferences.core.MutablePreferences) {
        val unlocked = parseAchievements(p[ACHIEVEMENTS] ?: "{}").toMutableMap()
        R10_ACHIEVEMENTS.forEach { achievement ->
            if (
                achievement.id !in R10_HISTORICAL_ACHIEVEMENTS &&
                achievement.id in unlocked &&
                achievementValue(p, achievement.key) < achievement.goal
            ) {
                unlocked.remove(achievement.id)
            }
        }
        p[ACHIEVEMENTS] = serializeAchievements(unlocked)
    }

    private fun parseHistory(raw: String): List<HistoryItem> = try {
        val a = JSONArray(raw)
        (0 until a.length()).mapNotNull { i ->
            val o = a.optJSONObject(i) ?: return@mapNotNull null
            HistoryItem(
                id = o.optString("id"),
                title = o.optString("title"),
                type = o.optString("type"),
                xp = o.optInt("xp"),
                timestamp = o.optLong("timestamp", o.optLong("ts")),
                date = o.optString("date", SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(o.optLong("timestamp", o.optLong("ts"))))),
                ref = o.optString("ref")
            )
        }
    } catch (_: Exception) { emptyList() }

    private fun parsePhotos(raw: String): List<ProgressPhoto> = try {
        val a = JSONArray(raw)
        (0 until a.length()).mapNotNull { i ->
            val o = a.optJSONObject(i) ?: return@mapNotNull null
            ProgressPhoto(
                id = o.optString("id"),
                timestamp = o.optLong("timestamp"),
                label = o.optString("label", "PROGRESS"),
                note = o.optString("note"),
                fullName = o.optString("fullName"),
                thumbName = o.optString("thumbName")
            )
        }.sortedByDescending { it.timestamp }
    } catch (_: Exception) { emptyList() }

    suspend fun addProgressPhoto(context: Context, photo: ProgressPhoto) {
        context.ascendDataStore.edit { p ->
            val items = parsePhotos(p[PHOTOS] ?: "[]").filterNot { it.id == photo.id }.toMutableList()
            items.add(photo)
            val array = JSONArray()
            items.sortedByDescending { it.timestamp }.forEach { item ->
                array.put(JSONObject()
                    .put("id", item.id)
                    .put("timestamp", item.timestamp)
                    .put("label", item.label)
                    .put("note", item.note)
                    .put("fullName", item.fullName)
                    .put("thumbName", item.thumbName))
            }
            p[PHOTOS] = array.toString()
            p[STATS_PHOTOS] = (p[STATS_PHOTOS] ?: 0) + 1
            val today = todayKey()
            val alreadyAwardedToday = parseHistory(p[HISTORY] ?: "[]").any { item ->
                item.type == "photo" && SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(item.timestamp)) == today
            }
            if (!alreadyAwardedToday) {
                awardXp(p, 15, "photo", "Progress photo check-in", "photo:checkin")
            }
            checkAchievementUnlocks(p)
        }
    }

    suspend fun removeProgressPhoto(context: Context, photoId: String) {
        context.ascendDataStore.edit { p ->
            val remaining = parsePhotos(p[PHOTOS] ?: "[]").filterNot { it.id == photoId }
            val array = JSONArray()
            remaining.forEach { item ->
                array.put(JSONObject()
                    .put("id", item.id)
                    .put("timestamp", item.timestamp)
                    .put("label", item.label)
                    .put("note", item.note)
                    .put("fullName", item.fullName)
                    .put("thumbName", item.thumbName))
            }
            p[PHOTOS] = array.toString()
        }
    }

    fun todayKey(): String = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())

    suspend fun ensureClientId(context: Context): String {
        var result = ""
        context.ascendDataStore.edit { p ->
            result = p[CLIENT_ID]?.takeIf(String::isNotBlank)
                ?: ("asc_" + UUID.randomUUID().toString().replace("-", ""))
            p[CLIENT_ID] = result
        }
        return result
    }

    private fun seededHash(value: String): Int {
        var hash = 0x811c9dc5.toInt()
        value.forEach { ch ->
            hash = hash xor ch.code
            hash *= 0x01000193
        }
        return hash
    }

    private fun seededRandom(seed: Int): () -> Double {
        var state = seed
        return {
            state += 0x6D2B79F5
            var t = state
            t = (t xor (t ushr 15)) * (1 or state)
            t = (t + ((t xor (t ushr 7)) * (61 or t))) xor t
            ((t xor (t ushr 14)).toLong() and 0xFFFFFFFFL).toDouble() / 4294967296.0
        }
    }

    private fun <T> seededShuffle(source: List<T>, random: () -> Double): List<T> {
        val result = source.toMutableList()
        for (i in result.lastIndex downTo 1) {
            val j = (random() * (i + 1)).toInt()
            val temp = result[i]
            result[i] = result[j]
            result[j] = temp
        }
        return result
    }

    suspend fun ensureToday(context: Context, catalog: GuideCatalog) {
        val today = todayKey()
        context.ascendDataStore.edit { p ->
            if (p[DAILY_DATE] != today) {
                val random = seededRandom(seededHash("looksmax:" + today))
                val studied = p[STUDIED] ?: emptySet()
                val unstudied = catalog.guides.filterNot { it.id in studied }
                val guidePool = if (unstudied.isNotEmpty()) unstudied else catalog.guides
                val guide = guidePool.getOrNull((random() * guidePool.size.coerceAtLeast(1)).toInt())
                val habits = seededShuffle(catalog.tasks, random).take(3)
                val ids = JSONArray()
                guide?.let { ids.put("guide:" + it.id) }
                habits.forEach { ids.put(it.id) }
                val last = p[LAST_STREAK_DATE]
                if (last != null && daysBetween(last, today) > 1) p[STREAK] = 0
                p[DAILY_STREAK_BEFORE] = JSONObject()
                    .put("current", p[STREAK] ?: 0)
                    .put("best", p[BEST_STREAK] ?: 0)
                    .put("lastDate", p[LAST_STREAK_DATE] ?: JSONObject.NULL)
                    .toString()
                p[DAILY_DATE] = today
                p[DAILY_IDS] = ids.toString()
                p[DAILY_DONE] = emptySet()
                p[PERFECT_PAID] = false
            }
        }
    }

    suspend fun toggleDailyTask(context: Context, task: DailyTask) {
        if (task.isGuide) return
        context.ascendDataStore.edit { p ->
            val done = (p[DAILY_DONE] ?: emptySet()).toMutableSet()
            val completing = task.id !in done
            if (completing) {
                done.add(task.id)
                p[STATS_TASKS] = (p[STATS_TASKS] ?: 0) + 1
                awardXp(p, task.xp, "task", task.title, "task:" + task.id)
                updateStreak(p)
            } else {
                done.remove(task.id)
                p[STATS_TASKS] = ((p[STATS_TASKS] ?: 0) - 1).coerceAtLeast(0)
                removeHistoryAndXp(p, "task:" + task.id, task.xp)
                if (p[PERFECT_PAID] == true) {
                    p[PERFECT_PAID] = false
                    p[STATS_PERFECT] = ((p[STATS_PERFECT] ?: 0) - 1).coerceAtLeast(0)
                    removeHistoryAndXp(p, "bonus:perfect", 25)
                }
            }
            p[DAILY_DONE] = done
            if (!completing) {
                restoreStreakIfNoXpToday(p)
                reconcileAchievementUnlocks(p)
            }
            val allIds = try {
                val a = JSONArray(p[DAILY_IDS] ?: "[]")
                (0 until a.length()).map { a.optString(it) }
            } catch (_: Exception) { emptyList() }
            if (completing && allIds.isNotEmpty() && allIds.all { it in done } && p[PERFECT_PAID] != true) {
                p[PERFECT_PAID] = true
                p[STATS_PERFECT] = (p[STATS_PERFECT] ?: 0) + 1
                awardXp(p, 25, "bonus", "Perfect day", "bonus:perfect")
            }
        }
    }

    suspend fun studyGuide(context: Context, guide: Guide) {
        context.ascendDataStore.edit { p ->
            val studied = (p[STUDIED] ?: emptySet()).toMutableSet()
            val firstStudy = studied.add(guide.id)
            p[STUDIED] = studied
            val categories = (p[STUDIED_CATEGORIES] ?: emptySet()).toMutableSet()
            categories.add(guide.category)
            p[STUDIED_CATEGORIES] = categories
            if (firstStudy) p[STATS_GUIDES] = (p[STATS_GUIDES] ?: 0) + 1
            val done = (p[DAILY_DONE] ?: emptySet()).toMutableSet()
            val guideTaskId = "guide:" + guide.id
            val todayIds = try {
                val a = JSONArray(p[DAILY_IDS] ?: "[]")
                (0 until a.length()).map { a.optString(it) }
            } catch (_: Exception) { emptyList() }
            if (guideTaskId in todayIds && done.add(guideTaskId)) {
                p[STATS_TASKS] = (p[STATS_TASKS] ?: 0) + 1
            }
            p[DAILY_DONE] = done
            if (todayIds.isNotEmpty() && todayIds.all { it in done } && p[PERFECT_PAID] != true) {
                p[PERFECT_PAID] = true
                p[STATS_PERFECT] = (p[STATS_PERFECT] ?: 0) + 1
                awardXp(p, 25, "bonus", "Perfect day", "bonus:perfect")
            }
            addHistory(p, "guide:" + guide.id, "Studied: " + guide.title, "guide", 0)
            checkAchievementUnlocks(p)
        }
    }

    suspend fun toggleFavorite(context: Context, guideId: String) {
        context.ascendDataStore.edit { p ->
            val favorites = (p[FAVORITES] ?: emptySet()).toMutableSet()
            if (!favorites.add(guideId)) favorites.remove(guideId)
            p[FAVORITES] = favorites
            checkAchievementUnlocks(p)
        }
    }

    private fun awardXp(p: androidx.datastore.preferences.core.MutablePreferences, xp: Int, type: String, title: String, ref: String) {
        if (xp <= 0) return
        updateStreak(p)
        p[XP] = (p[XP] ?: 0) + xp
        addHistory(p, ref, title, type, xp)
        checkAchievementUnlocks(p)
    }

    private fun addHistory(p: androidx.datastore.preferences.core.MutablePreferences, id: String, title: String, type: String, xp: Int) {
        val items = try { JSONArray(p[HISTORY] ?: "[]") } catch (_: Exception) { JSONArray() }
        val next = JSONArray()
        next.put(
            JSONObject()
                .put("id", id + ":" + System.currentTimeMillis())
                .put("ref", id)
                .put("date", todayKey())
                .put("title", title.take(160))
                .put("type", type)
                .put("xp", xp)
                .put("timestamp", System.currentTimeMillis())
        )
        for (i in 0 until items.length().coerceAtMost(999)) next.put(items.getJSONObject(i))
        p[HISTORY] = next.toString()
    }

    private fun removeHistoryAndXp(p: androidx.datastore.preferences.core.MutablePreferences, ref: String, fallbackXp: Int) {
        val items = try { JSONArray(p[HISTORY] ?: "[]") } catch (_: Exception) { JSONArray() }
        val next = JSONArray()
        var removed = false
        for (i in 0 until items.length()) {
            val o = items.optJSONObject(i) ?: continue
            if (!removed && o.optString("ref") == ref) {
                p[XP] = ((p[XP] ?: 0) - o.optInt("xp", fallbackXp)).coerceAtLeast(0)
                removed = true
            } else next.put(o)
        }
        if (!removed) p[XP] = ((p[XP] ?: 0) - fallbackXp).coerceAtLeast(0)
        p[HISTORY] = next.toString()
    }

    private fun updateStreak(p: androidx.datastore.preferences.core.MutablePreferences) {
        val today = todayKey()
        if (p[DAILY_STREAK_BEFORE].isNullOrBlank()) {
            p[DAILY_STREAK_BEFORE] = JSONObject()
                .put("current", p[STREAK] ?: 0)
                .put("best", p[BEST_STREAK] ?: 0)
                .put("lastDate", p[LAST_STREAK_DATE] ?: JSONObject.NULL)
                .toString()
        }
        if (p[LAST_STREAK_DATE] == today) return
        val last = p[LAST_STREAK_DATE]
        val next = if (last != null && daysBetween(last, today) == 1) (p[STREAK] ?: 0) + 1 else 1
        p[STREAK] = next
        p[BEST_STREAK] = maxOf(p[BEST_STREAK] ?: 0, next)
        p[LAST_STREAK_DATE] = today
    }

    private fun restoreStreakIfNoXpToday(p: androidx.datastore.preferences.core.MutablePreferences) {
        val today = todayKey()
        if (p[LAST_STREAK_DATE] != today) return
        val hasRemainingTodayXp = parseHistory(p[HISTORY] ?: "[]").any {
            it.date == today && it.xp > 0
        }
        if (hasRemainingTodayXp) return
        val before = try { JSONObject(p[DAILY_STREAK_BEFORE] ?: return) } catch (_: Exception) { return }
        val previousCurrent = before.optInt("current", 0).coerceAtLeast(0)
        val previousBest = before.optInt("best", 0).coerceAtLeast(0)
        p[STREAK] = previousCurrent
        p[BEST_STREAK] = maxOf(previousCurrent, previousBest)
        val previousDate = before.opt("lastDate")
        if (previousDate == null || previousDate == JSONObject.NULL || previousDate.toString().isBlank()) {
            p.remove(LAST_STREAK_DATE)
        } else {
            p[LAST_STREAK_DATE] = previousDate.toString()
        }
        p.remove(DAILY_STREAK_BEFORE)
    }

    private fun daysBetween(a: String, b: String): Int {
        return try {
            val fmt = SimpleDateFormat("yyyy-MM-dd", Locale.US)
            val da = fmt.parse(a) ?: return 0
            val db = fmt.parse(b) ?: return 0
            val ca = Calendar.getInstance().apply { time = da; set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0) }
            val cb = Calendar.getInstance().apply { time = db; set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0) }
            ((cb.timeInMillis - ca.timeInMillis) / 86_400_000L).toInt()
        } catch (_: Exception) { 0 }
    }

    suspend fun updateNotificationTime(context: Context, time: String) {
        val safe = time.takeIf { it.matches(Regex("^(?:[01]\\d|2[0-3]):[0-5]\\d$")) } ?: "20:00"
        context.ascendDataStore.edit { it[NOTIFICATION_TIME] = safe }
    }

    suspend fun notificationPrefs(context: Context): Pair<Boolean, String> {
        val preferences = context.ascendDataStore.data.first()
        val time = preferences[NOTIFICATION_TIME]?.takeIf { it.matches(Regex("^(?:[01]\\d|2[0-3]):[0-5]\\d$")) } ?: "20:00"
        return (preferences[NOTIFICATIONS_ENABLED] ?: false) to time
    }

    suspend fun pendingDailyTaskCount(context: Context): Int {
        val preferences = context.ascendDataStore.data.first()
        val ids = try { JSONArray(preferences[DAILY_IDS] ?: "[]") } catch (_: Exception) { JSONArray() }
        val done = preferences[DAILY_DONE] ?: emptySet()
        return (0 until ids.length()).count { ids.optString(it) !in done }
    }

    fun normalizeMentorSettings(raw: String): JSONObject {
        val defaults = JSONObject(DEFAULT_MENTOR_SETTINGS_JSON)
        val incoming = try { JSONObject(raw) } catch (_: Exception) { JSONObject() }
        val allowed = mapOf(
            "barrett" to listOf("directness", "humor", "detail", "strictness"),
            "chico" to listOf("sociability", "humor", "creativity", "detail"),
            "sean" to listOf("poise", "humor", "styleFocus", "detail")
        )
        allowed.forEach { (mentor, keys) ->
            val source = incoming.optJSONObject(mentor) ?: JSONObject()
            val normalized = JSONObject()
            val base = defaults.getJSONObject(mentor)
            keys.forEach { key -> normalized.put(key, source.optInt(key, base.optInt(key)).coerceIn(0, 100)) }
            incoming.put(mentor, normalized)
        }
        return incoming
    }

    fun mentorSettingsFor(raw: String, mentor: String): JSONObject {
        val all = normalizeMentorSettings(raw)
        return all.optJSONObject(mentor) ?: JSONObject(DEFAULT_MENTOR_SETTINGS_JSON).optJSONObject(mentor)!!
    }

    suspend fun updateMentorSetting(context: Context, mentor: String, key: String, value: Int) {
        val allowed = mapOf(
            "barrett" to setOf("directness", "humor", "detail", "strictness"),
            "chico" to setOf("sociability", "humor", "creativity", "detail"),
            "sean" to setOf("poise", "humor", "styleFocus", "detail")
        )
        if (key !in (allowed[mentor] ?: emptySet())) return
        context.ascendDataStore.edit { p ->
            val all = normalizeMentorSettings(p[MENTOR_SETTINGS] ?: DEFAULT_MENTOR_SETTINGS_JSON)
            val item = all.optJSONObject(mentor) ?: JSONObject()
            item.put(key, value.coerceIn(0, 100))
            all.put(mentor, item)
            p[MENTOR_SETTINGS] = all.toString()
        }
    }

    suspend fun updateNickname(context: Context, value: String) {
        context.ascendDataStore.edit { it[NICKNAME] = value.trim().take(32).ifBlank { "Ascender" } }
    }

    suspend fun updateSetting(context: Context, key: String, value: String) {
        context.ascendDataStore.edit { p ->
            when (key) {
                "theme" -> p[THEME] = value
                "language" -> p[LANGUAGE] = value
                "progressionMode" -> p[PROGRESSION_MODE] = if (value == "looksmaxxing") "looksmaxxing" else "standard"
            }
        }
    }

    suspend fun updateToggle(context: Context, key: String, value: Boolean) {
        context.ascendDataStore.edit { p ->
            when (key) {
                "grain" -> p[GRAIN] = value
                "reduceMotion" -> p[REDUCE_MOTION] = value
                "blurPhotos" -> p[BLUR_PHOTOS] = value
                "cloudflareFallback" -> p[CF_FALLBACK] = value
                "sharedMemory" -> p[SHARED_MEMORY] = value
                "notifications" -> p[NOTIFICATIONS_ENABLED] = value
            }
        }
    }

    fun readChatMessages(raw: String, threadId: String): List<ChatMessage> = try {
        val array = JSONObject(raw).optJSONArray(threadId) ?: JSONArray()
        (0 until array.length()).mapNotNull { i ->
            val o = array.optJSONObject(i) ?: return@mapNotNull null
            ChatMessage(
                id = o.optString("id"),
                role = o.optString("role", "assistant"),
                text = o.optString("text"),
                sender = o.optString("sender", threadId),
                timestamp = o.optLong("timestamp"),
                status = o.optString("status", "sent"),
                hasAttachment = o.optBoolean("hasAttachment", false),
                replyToId = if (o.isNull("replyToId")) null else o.optString("replyToId").takeIf(String::isNotBlank),
                followUps = o.optJSONArray("followUps")?.let { values ->
                    (0 until values.length()).map { values.optString(it) }.filter(String::isNotBlank).take(3)
                } ?: emptyList(),
                emotion = o.optString("emotion", "neutral"),
                error = if (o.isNull("error")) null else o.optString("error").takeIf(String::isNotBlank),
                autonomous = o.optBoolean("autonomous", false),
                failedTargets = o.optJSONArray("failedTargets")?.let { values ->
                    (0 until values.length()).map { values.optString(it) }
                        .filter { it in setOf("barrett", "chico", "sean") }.distinct().take(3)
                } ?: emptyList()
            )
        }
    } catch (_: Exception) { emptyList() }

    suspend fun saveChatMessages(context: Context, threadId: String, messages: List<ChatMessage>) {
        context.ascendDataStore.edit { p ->
            val root = try { JSONObject(p[CHATS] ?: "{}") } catch (_: Exception) { JSONObject() }
            val arr = JSONArray()
            messages.takeLast(400).forEach { m ->
                arr.put(
                    JSONObject()
                        .put("id", m.id)
                        .put("role", m.role)
                        .put("text", m.text.take(8000))
                        .put("sender", m.sender)
                        .put("timestamp", m.timestamp)
                        .put("status", m.status)
                        .put("hasAttachment", m.hasAttachment)
                        .put("replyToId", m.replyToId ?: JSONObject.NULL)
                        .put("followUps", JSONArray(m.followUps.take(3)))
                        .put("emotion", m.emotion.take(24))
                        .put("error", m.error?.take(400) ?: JSONObject.NULL)
                        .put("autonomous", m.autonomous)
                        .put("failedTargets", JSONArray(m.failedTargets.take(3)))
                )
            }
            root.put(threadId, arr)
            p[CHATS] = root.toString()
        }
    }

    fun currentAutonomousConfig(raw: String, threadId: String): ChatAutonomousConfig = try {
        val root = JSONObject(raw)
        val item = root.optJSONObject(threadId) ?: JSONObject()
        val frequency = item.optString("frequency", "normal")
        ChatAutonomousConfig(
            frequency = if (frequency in setOf("off", "rare", "normal", "active")) frequency else "normal",
            allowInitiative = item.optBoolean("allowInitiative", true),
            lastAt = item.optLong("lastAt", 0L).coerceAtLeast(0L),
            lastTopic = item.optString("lastTopic").take(160)
        )
    } catch (_: Exception) { ChatAutonomousConfig() }

    suspend fun saveAutonomousConfig(context: Context, threadId: String, config: ChatAutonomousConfig) {
        context.ascendDataStore.edit { p ->
            val root = try { JSONObject(p[AUTONOMOUS] ?: "{}") } catch (_: Exception) { JSONObject() }
            val validFrequency = config.frequency.takeIf { it in setOf("off", "rare", "normal", "active") } ?: "normal"
            val previous = root.optJSONObject(threadId) ?: JSONObject()
            root.put(threadId, JSONObject()
                .put("frequency", validFrequency)
                .put("allowInitiative", config.allowInitiative)
                .put("lastAt", previous.optLong("lastAt", config.lastAt))
                .put("lastTopic", previous.optString("lastTopic", config.lastTopic).take(160)))
            p[AUTONOMOUS] = root.toString()
        }
    }

    suspend fun recordAutonomousTurn(context: Context, threadId: String, topic: String) {
        context.ascendDataStore.edit { p ->
            val root = try { JSONObject(p[AUTONOMOUS] ?: "{}") } catch (_: Exception) { JSONObject() }
            val previous = root.optJSONObject(threadId) ?: JSONObject()
            previous.put("lastAt", System.currentTimeMillis())
            previous.put("lastTopic", topic.filter { it >= ' ' }.take(160))
            if (!previous.has("frequency")) previous.put("frequency", "normal")
            if (!previous.has("allowInitiative")) previous.put("allowInitiative", true)
            root.put(threadId, previous)
            p[AUTONOMOUS] = root.toString()
        }
    }

    suspend fun currentSnapshot(context: Context, catalog: GuideCatalog): AppSnapshot =
        context.ascendDataStore.data.first().toSnapshot(catalog)

    suspend fun saveGroup(context: Context, groupId: String, name: String, mentors: List<String>) {
        context.ascendDataStore.edit { p ->
            val groups = try { JSONObject(p[GROUPS] ?: "{}") } catch (_: Exception) { JSONObject() }
            val mentorArray = JSONArray()
            mentors.forEach { mentorArray.put(it) }
            groups.put(groupId, JSONObject().put("name", name.take(48)).put("mentors", mentorArray).put("updatedAt", System.currentTimeMillis()))
            p[GROUPS] = groups.toString()
        }
    }

    fun preparePlan(source: JSONObject): String {
        val plan = JSONObject(source.toString())
        if (!plan.has("startDate") || plan.optString("startDate").isBlank()) plan.put("startDate", todayKey())
        plan.put("durationDays", 30)
        plan.put("currentDay", 1)
        plan.put("status", "active")
        val days = plan.optJSONArray("days") ?: JSONArray()
        for (di in 0 until minOf(30, days.length())) {
            val day = days.optJSONObject(di) ?: JSONObject()
            day.put("dayNumber", di + 1)
            if (!day.has("date")) day.put("date", dayDate(plan.optString("startDate"), di))
            val tasks = day.optJSONArray("tasks") ?: JSONArray()
            for (ti in 0 until tasks.length()) {
                val task = tasks.optJSONObject(ti) ?: JSONObject()
                if (task.optString("id").isBlank()) task.put("id", "task_" + java.util.UUID.randomUUID().toString().replace("-", ""))
                if (!task.has("completionStatus")) task.put("completionStatus", "pending")
                if (!task.has("paidXp")) task.put("paidXp", false)
                if (!task.has("estimatedDuration")) task.put("estimatedDuration", task.optInt("estimatedDurationMinutes", 5))
            }
            day.put("tasks", tasks)
            day.put("estimatedTotalDuration", (0 until tasks.length()).sumOf { tasks.optJSONObject(it)?.optInt("estimatedDuration", 5) ?: 5 })
            day.put("completionStatus", "pending")
            day.put("perfectPaid", false)
            days.put(di, day)
        }
        plan.put("days", days)
        return plan.toString()
    }

    private fun dayDate(start: String, offset: Int): String {
        return try {
            val fmt = java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US)
            val date = fmt.parse(start) ?: java.util.Date()
            val calendar = java.util.Calendar.getInstance().apply { time = date; add(java.util.Calendar.DAY_OF_MONTH, offset) }
            fmt.format(calendar.time)
        } catch (_: Exception) { start }
    }

    suspend fun savePlanProposal(
        context: Context,
        rawPlan: String,
        mode: String,
        editingMentors: List<String> = emptyList(),
        addMentors: List<String> = emptyList()
    ) {
        val proposal = JSONObject()
            .put("plan", JSONObject(rawPlan))
            .put("mode", if (mode == "revise") "revise" else "new")
            .put("editingMentors", JSONArray(editingMentors))
            .put("addMentors", JSONArray(addMentors))
            .put("createdAt", System.currentTimeMillis())
        context.ascendDataStore.edit { it[PLAN_PROPOSAL] = proposal.toString() }
    }

    private fun mergePlanRevision(
        previous: JSONObject,
        revised: JSONObject,
        editingMentors: Set<String>,
        addMentors: Set<String>
    ): JSONObject {
        val merged = JSONObject(previous.toString())
        val oldDays = previous.optJSONArray("days") ?: JSONArray()
        val newDays = revised.optJSONArray("days") ?: JSONArray()
        val startDate = previous.optString("startDate", todayKey())
        val currentDay = planDay(startDate, todayKey())
        val nextMentors = listOf("barrett", "chico", "sean").filter {
            it in (previous.optJSONArray("participatingMentorIds")?.let { arr ->
                (0 until arr.length()).map { i -> arr.optString(i) }.toSet()
            } ?: emptySet()) || it in editingMentors || it in addMentors
        }
        val revisedByDay = (0 until newDays.length()).mapNotNull { newDays.optJSONObject(it) }
            .associateBy { it.optInt("dayNumber") }

        for (dayIndex in 0 until minOf(30, oldDays.length())) {
            val oldDay = oldDays.optJSONObject(dayIndex) ?: continue
            val dayNumber = oldDay.optInt("dayNumber", dayIndex + 1)
            if (dayNumber < currentDay) continue
            val revDay = revisedByDay[dayNumber] ?: continue
            val oldTasks = oldDay.optJSONArray("tasks") ?: JSONArray()
            val revTasks = revDay.optJSONArray("tasks") ?: JSONArray()
            val preserved = mutableListOf<JSONObject>()
            val preservedIds = mutableSetOf<String>()

            for (i in 0 until oldTasks.length()) {
                val task = oldTasks.optJSONObject(i) ?: continue
                val mentor = task.optString("mentorId", "barrett")
                if (task.optString("completionStatus") == "completed" || mentor !in editingMentors) {
                    preserved.add(JSONObject(task.toString()))
                    preservedIds.add(task.optString("id"))
                }
            }

            val combined = JSONArray()
            preserved.forEach { combined.put(it) }
            for (i in 0 until revTasks.length()) {
                val task = revTasks.optJSONObject(i) ?: continue
                val mentor = task.optString(
                    "mentorId",
                    editingMentors.firstOrNull() ?: addMentors.firstOrNull() ?: "barrett"
                )
                val id = task.optString("id").ifBlank {
                    "task_rev_d" + dayNumber + "_" + UUID.randomUUID().toString().replace("-", "")
                }
                if ((mentor in editingMentors || mentor in addMentors) && id !in preservedIds) {
                    val instructions = when (val raw = task.opt("instructions")) {
                        is JSONArray -> JSONArray(raw.toString())
                        is String -> JSONArray().apply {
                            raw.split(Regex("\\r?\\n|(?=\\s*\\d+[).]\\s+)"))
                                .map { it.trim() }.filter { it.isNotBlank() }.forEach { put(it) }
                        }
                        else -> JSONArray()
                    }
                    val copy = JSONObject()
                        .put("id", id)
                        .put("title", task.optString("title"))
                        .put("description", task.optString("description"))
                        .put("category", task.optString("category", "habits"))
                        .put("mentorId", mentor)
                        .put("estimatedDuration", task.optInt("estimatedDuration", task.optInt("estimatedDurationMinutes", 5)).coerceAtLeast(1))
                        .put("instructions", instructions)
                        .put("linkedExerciseId", task.opt("linkedExerciseId") ?: JSONObject.NULL)
                        .put("completionStatus", "pending")
                        .put("completedAt", JSONObject.NULL)
                        .put("paidXp", false)
                    combined.put(copy)
                }
            }

            oldDay.put("tasks", combined)
            val isRecovery = combined.length() == 0 && revDay.optBoolean("isRecovery")
            oldDay.put("isRecovery", isRecovery)
            val hasOtherMentors = preserved.any { it.optString("mentorId", "barrett") !in editingMentors }
            if (!hasOtherMentors) {
                if (revDay.has("title")) oldDay.put("title", revDay.optString("title"))
                if (revDay.has("description")) oldDay.put("description", revDay.optString("description"))
                val focus = revDay.optJSONArray("focusAreas")
                if (focus != null && focus.length() > 0) oldDay.put("focusAreas", JSONArray(focus.toString()))
            } else {
                val focus = oldDay.optJSONArray("focusAreas") ?: JSONArray()
                val focusSet = (0 until focus.length()).map { focus.optString(it) }.toMutableSet()
                val revisedFocus = revDay.optJSONArray("focusAreas") ?: JSONArray()
                for (i in 0 until revisedFocus.length()) focusSet.add(revisedFocus.optString(i))
                oldDay.put("focusAreas", JSONArray(focusSet.take(6)))
            }
            oldDay.put("date", dayDate(startDate, dayNumber - 1))
            val completedCount = (0 until combined.length()).count {
                combined.optJSONObject(it)?.optString("completionStatus") == "completed"
            }
            oldDay.put("completionStatus", when {
                combined.length() == 0 -> if (isRecovery) "completed" else "pending"
                completedCount == combined.length() -> "completed"
                completedCount > 0 -> "in_progress"
                else -> "pending"
            })
            oldDay.put("estimatedTotalDuration", (0 until combined.length()).sumOf {
                combined.optJSONObject(it)?.optInt("estimatedDuration", 5) ?: 5
            })
            oldDays.put(dayIndex, oldDay)
        }

        merged.put("days", oldDays)
        merged.put("participatingMentorIds", JSONArray(nextMentors))
        merged.put("currentDay", currentDay)
        merged.put("durationDays", 30)
        merged.put("startDate", startDate)
        merged.put("status", "active")
        merged.put("version", previous.optInt("version", 1) + 1)
        val oldMentors = previous.optJSONArray("participatingMentorIds") ?: JSONArray()
        val hasUneditedMentor = (0 until oldMentors.length()).any {
            oldMentors.optString(it) !in editingMentors
        }
        if (revised.has("title") && (!hasUneditedMentor || addMentors.isNotEmpty())) {
            merged.put("title", revised.optString("title"))
        }
        if (revised.has("description") && !hasUneditedMentor) {
            merged.put("description", revised.optString("description"))
        }
        return merged
    }

    suspend fun approvePlanProposal(context: Context) {
        context.ascendDataStore.edit { p ->
            val proposal = try { JSONObject(p[PLAN_PROPOSAL] ?: "") } catch (_: Exception) { null } ?: return@edit
            val incoming = proposal.optJSONObject("plan") ?: return@edit
            val previous = try { JSONObject(p[PLAN] ?: "") } catch (_: Exception) { null }
            val nextPlan = if (proposal.optString("mode") == "revise" && previous != null) {
                val editArray = proposal.optJSONArray("editingMentors") ?: JSONArray()
                val editing = (0 until editArray.length()).map { editArray.optString(it) }.toSet()
                val addArray = proposal.optJSONArray("addMentors") ?: JSONArray()
                val adding = (0 until addArray.length()).map { addArray.optString(it) }.toSet()
                mergePlanRevision(previous, incoming, editing, adding)
            } else {
                JSONObject(preparePlan(incoming))
            }
            p[PLAN] = nextPlan.toString()
            p[PLAN_PROPOSAL] = ""
            val completedIds = mutableSetOf<String>()
            val nextDays = nextPlan.optJSONArray("days") ?: JSONArray()
            for (di in 0 until nextDays.length()) {
                val day = nextDays.optJSONObject(di) ?: continue
                val tasks = day.optJSONArray("tasks") ?: continue
                for (ti in 0 until tasks.length()) {
                    val task = tasks.optJSONObject(ti) ?: continue
                    if (task.optString("completionStatus") == "completed") {
                        completedIds.add(task.optString("id"))
                    }
                }
            }
            p[PLAN_DONE] = completedIds
        }
    }

    suspend fun discardPlanProposal(context: Context) {
        context.ascendDataStore.edit { it[PLAN_PROPOSAL] = "" }
    }

    private fun shiftDate(value: String, offset: Int): String {
        return try {
            val fmt = java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US)
            val date = fmt.parse(value) ?: java.util.Date()
            val calendar = java.util.Calendar.getInstance().apply { time = date; add(java.util.Calendar.DAY_OF_MONTH, offset) }
            fmt.format(calendar.time)
        } catch (_: Exception) { value }
    }

    private fun planDay(start: String, reference: String): Int =
        (daysBetween(start, reference) + 1).coerceIn(1, 30)

    suspend fun refreshPlanLifecycle(context: Context) {
        context.ascendDataStore.edit { p ->
            val raw = p[PLAN] ?: return@edit
            val plan = try { JSONObject(raw) } catch (_: Exception) { return@edit }
            if (plan.optString("status", "active") != "active") return@edit
            val start = plan.optString("startDate")
            if (start.isBlank()) return@edit
            val elapsed = daysBetween(start, todayKey())
            if (elapsed >= 30) {
                plan.put("status", "completed")
                plan.put("currentDay", 30)
                plan.put("completedAt", todayKey())
                plan.put("completionSummary", JSONObject()
                    .put("completedTasks", (p[PLAN_DONE] ?: emptySet()).size)
                    .put("totalTasks", plan.optJSONArray("days")?.let { a -> (0 until a.length()).sumOf { a.optJSONObject(it)?.optJSONArray("tasks")?.length() ?: 0 } } ?: 0))
            } else {
                plan.put("currentDay", planDay(start, todayKey()))
            }
            p[PLAN] = plan.toString()
        }
    }

    suspend fun pausePlan(context: Context) {
        context.ascendDataStore.edit { p ->
            val plan = try { JSONObject(p[PLAN] ?: "") } catch (_: Exception) { null } ?: return@edit
            if (plan.optString("status", "active") != "active") return@edit
            val today = todayKey()
            plan.put("currentDay", planDay(plan.optString("startDate", today), today))
            plan.put("status", "paused")
            plan.put("pausedAt", today)
            p[PLAN] = plan.toString()
        }
    }

    suspend fun resumePlan(context: Context) {
        context.ascendDataStore.edit { p ->
            val plan = try { JSONObject(p[PLAN] ?: "") } catch (_: Exception) { null } ?: return@edit
            if (plan.optString("status") != "paused") return@edit
            val pausedAt = plan.optString("pausedAt", todayKey())
            val pauseDays = daysBetween(pausedAt, todayKey()).coerceAtLeast(0)
            plan.put("startDate", shiftDate(plan.optString("startDate", todayKey()), pauseDays))
            plan.put("status", "active")
            plan.put("currentDay", planDay(plan.optString("startDate"), todayKey()))
            plan.remove("pausedAt")
            p[PLAN] = plan.toString()
        }
    }

    suspend fun togglePlanTask(context: Context, taskId: String) {
        context.ascendDataStore.edit { p ->
            val plan = try { JSONObject(p[PLAN] ?: "") } catch (_: Exception) { null } ?: return@edit
            if (plan.optString("status", "active") != "active") return@edit
            val startDate = plan.optString("startDate", todayKey())
            val currentDay = planDay(startDate, todayKey())
            val days = plan.optJSONArray("days") ?: JSONArray()
            val done = (p[PLAN_DONE] ?: emptySet()).toMutableSet()
            var changed = false

            for (di in 0 until days.length()) {
                val day = days.optJSONObject(di) ?: continue
                val dayNumber = day.optInt("dayNumber", di + 1)
                if (dayNumber > currentDay) continue
                val tasks = day.optJSONArray("tasks") ?: continue
                for (ti in 0 until tasks.length()) {
                    val task = tasks.optJSONObject(ti) ?: continue
                    if (task.optString("id") != taskId) continue
                    val completing = task.optString("completionStatus") != "completed"
                    if (completing) {
                        task.put("completionStatus", "completed")
                        task.put("completedAt", System.currentTimeMillis())
                        if (!task.optBoolean("paidXp")) {
                            task.put("paidXp", true)
                            p[STATS_TASKS] = (p[STATS_TASKS] ?: 0) + 1
                            updateStreak(p)
                            val planId = plan.optString("id", "active")
                            awardXp(
                                p,
                                15,
                                "task",
                                task.optString("title", "Plan task"),
                                "plan:" + planId + ":d" + dayNumber + ":" + taskId
                            )
                        }
                        done.add(taskId)
                    } else {
                        task.put("completionStatus", "pending")
                        task.put("completedAt", JSONObject.NULL)
                        done.remove(taskId)
                        // R10 keeps paid XP after a task is unchecked; re-completing never pays twice.
                    }

                    val completeCount = (0 until tasks.length()).count {
                        tasks.optJSONObject(it)?.optString("completionStatus") == "completed"
                    }
                    val dayComplete = tasks.length() > 0 && completeCount == tasks.length()
                    day.put("completionStatus", when {
                        dayComplete -> "completed"
                        completeCount > 0 -> "in_progress"
                        else -> "pending"
                    })
                    if (dayComplete && !day.optBoolean("perfectPaid")) {
                        day.put("perfectPaid", true)
                        p[STATS_PERFECT] = (p[STATS_PERFECT] ?: 0) + 1
                        awardXp(p, 25, "bonus", "Perfect day bonus", "bonus:perfect")
                    }
                    changed = true
                    break
                }
                if (changed) break
            }
            if (changed) {
                p[PLAN] = plan.toString()
                p[PLAN_DONE] = done
            }
        }
    }

    suspend fun savePracticeResume(context: Context, resume: PracticeResume) {
        context.ascendDataStore.edit { it[PRACTICE_RESUME] = practiceResumeJson(resume).toString() }
    }

    suspend fun clearPracticeResume(context: Context, guideId: String) {
        context.ascendDataStore.edit { p ->
            val current = parsePracticeResume(p[PRACTICE_RESUME] ?: "")
            if (current?.guideId == guideId) p[PRACTICE_RESUME] = ""
        }
    }

    suspend fun recordPracticeComplete(context: Context, guideId: String, elapsedSeconds: Int) {
        context.ascendDataStore.edit { p ->
            val root = try { JSONObject(p[PRACTICE_STATS] ?: "{}") } catch (_: Exception) { JSONObject() }
            val previous = root.optJSONObject(guideId) ?: JSONObject()
            root.put(guideId, JSONObject()
                .put("count", previous.optInt("count", 0) + 1)
                .put("totalSeconds", previous.optInt("totalSeconds", previous.optInt("totalSec", 0)) + elapsedSeconds.coerceAtLeast(0))
                .put("lastAt", System.currentTimeMillis()))
            p[PRACTICE_STATS] = root.toString()
            if (parsePracticeResume(p[PRACTICE_RESUME] ?: "")?.guideId == guideId) p[PRACTICE_RESUME] = ""
        }
    }

    suspend fun markChatError(context: Context, threadId: String, message: String) {
        context.ascendDataStore.edit { p ->
            val root = try { JSONObject(p[CHATS] ?: "{}") } catch (_: Exception) { JSONObject() }
            val items = root.optJSONArray(threadId) ?: return@edit
            for (i in items.length() - 1 downTo 0) {
                val msg = items.optJSONObject(i) ?: continue
                if (msg.optString("role") == "user" && msg.optString("status") == "sending") {
                    msg.put("status", "error")
                    msg.put("error", message.take(400))
                    break
                }
            }
            root.put(threadId, items)
            p[CHATS] = root.toString()
        }
    }

    suspend fun clearAll(context: Context) {
        ProgressPhotoFiles.clear(context)
        context.ascendDataStore.edit { it.clear() }
    }

    suspend fun restoreImportedData(
        context: Context,
        state: JSONObject,
        photos: List<ProgressPhoto>,
        plansBucket: JSONObject?,
        nativeChats: JSONObject?,
        nativeGroups: JSONObject?,
        nativePlanJson: String?,
        nativePlanDone: Set<String>,
        nativePlanProposalJson: String?,
        nativeSharedMemory: Boolean?,
        nativeClientId: String?,
        nativeAutonomousJson: String? = null,
        nativeMentorSettingsJson: String? = null
    ) {
        val daily = state.optJSONObject("daily") ?: JSONObject()
        val dailyTasks = daily.optJSONArray("tasks") ?: JSONArray()
        val dailyIds = JSONArray()
        val dailyDone = mutableSetOf<String>()
        for (i in 0 until dailyTasks.length()) {
            val task = dailyTasks.optJSONObject(i) ?: continue
            val id = task.optString("id")
            if (id.isBlank()) continue
            dailyIds.put(id)
            if (task.optBoolean("done")) dailyDone.add(id)
        }

        val historySource = state.optJSONArray("history") ?: JSONArray()
        val normalizedHistory = JSONArray()
        for (i in 0 until historySource.length().coerceAtMost(5000)) {
            val item = historySource.optJSONObject(i) ?: continue
            val timestamp = item.optLong("ts", item.optLong("timestamp", 0L))
            val date = item.optString("date").ifBlank {
                SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(timestamp))
            }
            normalizedHistory.put(JSONObject()
                .put("id", item.optString("id").ifBlank { "imported:$timestamp:$i" })
                .put("ref", item.optString("ref"))
                .put("date", date)
                .put("title", item.optString("title").take(160))
                .put("type", item.optString("type"))
                .put("xp", item.optInt("xp"))
                .put("timestamp", timestamp))
        }

        val studiedObject = state.optJSONObject("studied") ?: JSONObject()
        val studied = mutableSetOf<String>()
        val studiedKeys = studiedObject.keys()
        while (studiedKeys.hasNext()) studied.add(studiedKeys.next())
        val favoritesArray = state.optJSONArray("favorites") ?: JSONArray()
        val favorites = (0 until favoritesArray.length()).mapNotNull { favoritesArray.optString(it).takeIf(String::isNotBlank) }.toSet()

        val planBucket = plansBucket ?: JSONObject()
        val planMap = planBucket.optJSONObject("plans") ?: JSONObject()
        val preferredPlanId = planBucket.optString("activePlanId")
        var importedPlan: JSONObject? = if (preferredPlanId.isNotBlank()) planMap.optJSONObject(preferredPlanId) else null
        if (importedPlan == null) {
            val keys = planMap.keys()
            while (keys.hasNext() && importedPlan == null) {
                val candidate = planMap.optJSONObject(keys.next()) ?: continue
                if (candidate.optString("status") == "active" || candidate.optString("status") == "paused") importedPlan = candidate
            }
        }
        if (importedPlan == null && !nativePlanJson.isNullOrBlank()) {
            importedPlan = try { JSONObject(nativePlanJson) } catch (_: Exception) { null }
        }
        val planCompleted = nativePlanDone.toMutableSet()
        if (planCompleted.isEmpty() && importedPlan != null) {
            val days = importedPlan.optJSONArray("days") ?: JSONArray()
            for (di in 0 until days.length()) {
                val tasks = days.optJSONObject(di)?.optJSONArray("tasks") ?: continue
                for (ti in 0 until tasks.length()) {
                    val task = tasks.optJSONObject(ti) ?: continue
                    if (task.optString("completionStatus") == "completed") task.optString("id").takeIf(String::isNotBlank)?.let(planCompleted::add)
                }
            }
        }

        val photoArray = JSONArray()
        photos.forEach { photo ->
            photoArray.put(JSONObject()
                .put("id", photo.id)
                .put("timestamp", photo.timestamp)
                .put("label", photo.label)
                .put("note", photo.note)
                .put("fullName", photo.fullName)
                .put("thumbName", photo.thumbName))
        }

        val profile = state.optJSONObject("profile") ?: JSONObject()
        val streak = state.optJSONObject("streak") ?: JSONObject()
        val importedAchievements = parseAchievements(state.optJSONObject("achievements")?.toString() ?: "{}")
        val importedStudiedCategories = loadCatalog(context).guides
            .filter { it.id in studied }.map { it.category }.toSet()
        val stats = state.optJSONObject("stats") ?: JSONObject()
        val practiceState = state.optJSONObject("practice") ?: JSONObject()
        val importedPracticeStats = practiceState.optJSONObject("sessions") ?: JSONObject()
        val importedPracticeResume = practiceState.optJSONObject("resume")
        val settings = state.optJSONObject("settings") ?: JSONObject()
        val notifications = settings.optJSONObject("notifications") ?: JSONObject()
        val appearance = settings.optJSONObject("appearance") ?: JSONObject()
        val importedProgressionMode = settings.optString("progressionMode", "standard")
            .takeIf { it == "looksmaxxing" } ?: "standard"
        val privacy = settings.optJSONObject("privacy") ?: JSONObject()
        val incomingClientId: String? = context.ascendDataStore.data.first()[CLIENT_ID]

        context.ascendDataStore.edit { p ->
            p.clear()
            p[XP] = state.optInt("xp", 0).coerceAtLeast(0)
            p[NICKNAME] = profile.optString("nickname", "Ascender").take(32).ifBlank { "Ascender" }
            p[STREAK] = streak.optInt("current", 0).coerceAtLeast(0)
            p[BEST_STREAK] = streak.optInt("best", 0).coerceAtLeast(0)
            streak.optString("lastDate").takeIf { it.matches(Regex("\\d{4}-\\d{2}-\\d{2}")) }?.let { p[LAST_STREAK_DATE] = it }
            p[STATS_TASKS] = stats.optInt("tasks", 0).coerceAtLeast(0)
            p[STATS_GUIDES] = stats.optInt("guides", 0).coerceAtLeast(0)
            p[STATS_PERFECT] = stats.optInt("perfect", 0).coerceAtLeast(0)
            p[STATS_PHOTOS] = stats.optInt("photos", photos.size).coerceAtLeast(photos.size)
            p[DAILY_DATE] = daily.optString("date").ifBlank { todayKey() }
            p[DAILY_IDS] = dailyIds.toString()
            p[DAILY_DONE] = dailyDone
            p[PERFECT_PAID] = daily.optBoolean("perfectPaid", false)
            p[STUDIED] = studied
            p[STUDIED_CATEGORIES] = importedStudiedCategories
            p[FAVORITES] = favorites
            p[ACHIEVEMENTS] = serializeAchievements(importedAchievements)
            p[PRACTICE_STATS] = importedPracticeStats.toString()
            p[PRACTICE_RESUME] = importedPracticeResume?.toString() ?: ""
            p[HISTORY] = normalizedHistory.toString()
            p[PHOTOS] = photoArray.toString()
            p[CHATS] = nativeChats?.toString() ?: "{}"
            p[GROUPS] = nativeGroups?.toString() ?: "{}"
            p[AUTONOMOUS] = nativeAutonomousJson ?: "{}"
            p[PLAN] = importedPlan?.toString() ?: ""
            p[PLAN_PROPOSAL] = nativePlanProposalJson ?: ""
            p[PLAN_DONE] = planCompleted
            val language = settings.optString("language", "ru")
            p[LANGUAGE] = if (language == "en") "en" else "ru"
            p[THEME] = if (appearance.optString("theme", "dark") == "light") "light" else "dark"
            p[PROGRESSION_MODE] = importedProgressionMode
            p[MENTOR_SETTINGS] = normalizeMentorSettings(nativeMentorSettingsJson ?: DEFAULT_MENTOR_SETTINGS_JSON).toString()
            p[GRAIN] = appearance.optBoolean("grain", true)
            p[REDUCE_MOTION] = appearance.optBoolean("reduceMotion", false)
            p[BLUR_PHOTOS] = privacy.optBoolean("blurPhotos", true)
            p[CF_FALLBACK] = privacy.optBoolean("cloudflareFallback", false)
            p[SHARED_MEMORY] = nativeSharedMemory ?: true
            p[NOTIFICATIONS_ENABLED] = notifications.optBoolean("enabled", false)
            p[NOTIFICATION_TIME] = notifications.optString("time", "20:00")
                .takeIf { it.matches(Regex("^(?:[01]\\d|2[0-3]):[0-5]\\d$")) } ?: "20:00"
            p[CLIENT_ID] = nativeClientId?.takeIf(String::isNotBlank)
                ?: incomingClientId?.takeIf(String::isNotBlank)
                ?: ("asc_" + UUID.randomUUID().toString().replace("-", ""))
            checkAchievementUnlocks(p)
        }
    }

    fun buildBackup(snapshot: AppSnapshot): String {
        val state = JSONObject()
            .put("version", 3)
            .put("xp", snapshot.xp)
            .put("profile", JSONObject().put("nickname", snapshot.nickname))
            .put("settings", JSONObject().put("notifications", JSONObject()
                .put("enabled", snapshot.notificationsEnabled).put("time", snapshot.notificationTime)))
            .put("streak", JSONObject().put("current", snapshot.streak).put("best", snapshot.bestStreak))
            .put("stats", JSONObject().put("tasks", snapshot.statsTasks).put("guides", snapshot.statsGuides).put("perfect", snapshot.statsPerfect).put("photos", snapshot.statsPhotos))
            .put("studied", JSONObject())
            .put("favorites", JSONArray(snapshot.favorites.toList()))
            .put("autonomous", JSONObject(snapshot.autonomousJson))
            .put("achievements", JSONObject().apply { snapshot.achievements.forEach { (id, timestamp) -> put(id, timestamp) } })
            .put("practice", JSONObject()
                .put("sessions", JSONObject().apply {
                    snapshot.practiceStats.forEach { (id, stats) ->
                        put(id, JSONObject().put("count", stats.count).put("totalSeconds", stats.totalSeconds).put("lastAt", stats.lastAt))
                    }
                })
                .put("resume", snapshot.practiceResume?.let { practiceResumeJson(it) } ?: JSONObject.NULL))
        snapshot.studied.forEach { state.getJSONObject("studied").put(it, System.currentTimeMillis()) }
        val plans = JSONObject().put("nativePlanJson", snapshot.planJson).put("completedTaskIds", JSONArray(snapshot.planDone.toList()))
        return JSONObject()
            .put("app", "ascend")
            .put("format", 2)
            .put("schema", 3)
            .put("exportedAt", Date().toString())
            .put("state", state)
            .put("plans", plans)
            .put("nativeChats", JSONObject(snapshot.chatJson))
            .toString(2)
    }
}
