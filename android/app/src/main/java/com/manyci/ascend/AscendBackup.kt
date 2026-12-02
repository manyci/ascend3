package com.manyci.ascend

import android.content.Context
import android.graphics.BitmapFactory
import android.util.Base64
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

internal object AscendBackup {
    private const val MAX_PHOTOS = 500
    private const val MAX_IMAGE = 30 * 1024 * 1024
    private const val MAX_TOTAL = 180 * 1024 * 1024

    suspend fun exportBackup(context: Context, snapshot: AppSnapshot): String = withContext(Dispatchers.IO) {
        require(snapshot.photos.size <= MAX_PHOTOS) { "В фотоархиве слишком много фотографий." }
        val state = JSONObject()
            .put("version", 3)
            .put("createdAt", System.currentTimeMillis())
            .put("profile", JSONObject().put("nickname", snapshot.nickname).put("avatar", JSONObject.NULL))
            .put("xp", snapshot.xp)
            .put("streak", JSONObject().put("current", snapshot.streak).put("best", snapshot.bestStreak).put("lastDate", snapshot.streakLastDate ?: JSONObject.NULL))
            .put("stats", JSONObject().put("tasks", snapshot.statsTasks).put("guides", snapshot.statsGuides).put("perfect", snapshot.statsPerfect).put("photos", snapshot.statsPhotos))
            .put("days", buildDayStats(snapshot.history))
            .put("daily", JSONObject()
                .put("date", snapshot.dailyDate)
                .put("guideId", snapshot.dailyTasks.firstOrNull { it.isGuide }?.guideId ?: JSONObject.NULL)
                .put("perfectPaid", snapshot.dailyPerfectPaid)
                .put("tasks", JSONArray().apply {
                    snapshot.dailyTasks.forEach { task ->
                        put(JSONObject().put("id", task.id).put("kind", if (task.isGuide) "guide" else "habit")
                            .put("title", task.title).put("cat", task.category).put("xp", task.xp).put("done", task.done))
                    }
                }))
            .put("history", buildHistory(snapshot.history))
            .put("studied", JSONObject().apply { snapshot.studied.forEach { put(it, System.currentTimeMillis()) } })
            .put("favorites", JSONArray(snapshot.favorites.toList()))
            .put("achievements", JSONObject().apply {
                snapshot.achievements.forEach { (id, timestamp) -> put(id, timestamp) }
            })
            .put("practice", JSONObject()
                .put("sessions", JSONObject().apply {
                    snapshot.practiceStats.forEach { (id, stats) ->
                        put(id, JSONObject().put("count", stats.count).put("totalSeconds", stats.totalSeconds).put("lastAt", stats.lastAt))
                    }
                })
                .put("resume", snapshot.practiceResume?.let {
                    JSONObject().put("guideId", it.guideId).put("step", it.step).put("remaining", it.remaining)
                        .put("elapsedSeconds", it.elapsedSeconds).put("repSet", it.repSet).put("repCount", it.repCount)
                        .put("view", it.view).put("phase", it.phase).put("paused", it.paused)
                } ?: JSONObject.NULL))
            .put("lastLevel", 1)
            .put("settings", JSONObject()
                .put("language", snapshot.language)
                .put("progressionMode", snapshot.progressionMode)
                .put("notifications", JSONObject()
                    .put("enabled", snapshot.notificationsEnabled)
                    .put("time", snapshot.notificationTime))
                .put("appearance", JSONObject().put("theme", snapshot.theme).put("grain", snapshot.grain).put("reduceMotion", snapshot.reduceMotion))
                .put("privacy", JSONObject().put("blurPhotos", snapshot.blurPhotos).put("cloudflareFallback", snapshot.cloudflareFallback)))

        val photoArray = JSONArray()
        var total = 0L
        snapshot.photos.sortedByDescending { it.timestamp }.forEach { photo ->
            val full = ProgressPhotoFiles.readBytes(context, photo.fullName)
            val thumb = ProgressPhotoFiles.readBytes(context, photo.thumbName)
            total += full.size.toLong() + thumb.size.toLong()
            require(full.size <= MAX_IMAGE && thumb.size <= MAX_IMAGE && total <= MAX_TOTAL) {
                "Размер фотоархива превышает лимит резервной копии."
            }
            photoArray.put(JSONObject().put("id", photo.id).put("ts", photo.timestamp)
                .put("label", photo.label).put("note", photo.note)
                .put("thumb", dataUrl(thumb)).put("data", dataUrl(full)))
        }
        val utc = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply { timeZone = TimeZone.getTimeZone("UTC") }
        JSONObject()
            .put("app", "ascend").put("format", 2).put("schema", 3)
            .put("exportedAt", utc.format(Date())).put("state", state).put("photos", photoArray)
            .put("plans", planBucket(snapshot.planJson)).put("nativeChats", JSONObject(snapshot.chatJson))
            .put("nativeGroups", JSONObject(snapshot.groupsJson)).put("nativePlanJson", snapshot.planJson)
            .put("nativePlanDone", JSONArray(snapshot.planDone.toList()))
            .put("nativePlanProposalJson", snapshot.pendingPlanProposalJson)
            .put("nativeSharedMemory", snapshot.sharedMemory).put("nativeClientId", snapshot.clientId)
            .put("nativeAutonomous", JSONObject(snapshot.autonomousJson))
            .put("nativeMentorSettings", AscendStore.normalizeMentorSettings(snapshot.mentorSettingsJson))
            .toString(2)
    }

    suspend fun importBackup(context: Context, raw: String) = withContext(Dispatchers.IO) {
        require(raw.length <= 260 * 1024 * 1024) { "Файл резервной копии слишком большой." }
        val root = try { JSONObject(raw) } catch (_: Exception) {
            throw IllegalArgumentException("Это не JSON-файл резервной копии.")
        }
        require(root.optString("app") == "ascend" || root.optString("app") == "looksmax") {
            "Неизвестный формат резервной копии."
        }
        require(root.optInt("format", 1) in 1..2) { "Формат резервной копии не поддерживается." }
        val state = root.optJSONObject("state") ?: throw IllegalArgumentException("В файле нет состояния.")
        require(state.optDouble("xp", -1.0) >= 0.0 && state.optInt("version", 1) in 1..3) {
            "Некорректная версия состояния или XP."
        }
        validateState(state)
        val rawPhotos = root.optJSONArray("photos") ?: JSONArray()
        require(rawPhotos.length() <= MAX_PHOTOS) { "В резервной копии слишком много фотографий." }
        val ids = mutableSetOf<String>()
        val photos = mutableListOf<ImportedProgressPhotoFile>()
        var total = 0L
        for (i in 0 until rawPhotos.length()) {
            val item = rawPhotos.optJSONObject(i) ?: throw IllegalArgumentException("Повреждена фотография №" + (i + 1) + ".")
            val id = item.optString("id")
            require(id.isNotBlank() && id.length <= 100 && ids.add(id)) { "Некорректный ID фотографии №" + (i + 1) + "." }
            val ts = item.optLong("ts")
            require(ts > 0) { "У фотографии №" + (i + 1) + " нет даты." }
            val full = decode(item.optString("data"))
            val thumb = decode(item.optString("thumb"))
            total += full.bytes.size.toLong() + thumb.bytes.size.toLong()
            require(full.bytes.size <= MAX_IMAGE && thumb.bytes.size <= MAX_IMAGE && total <= MAX_TOTAL) {
                "Фотоархив превышает лимит импорта."
            }
            checkImage(full)
            checkImage(thumb)
            photos.add(ImportedProgressPhotoFile(id, ts, item.optString("label", "PROGRESS"),
                item.optString("note").take(200), full.extension, thumb.extension, full.bytes, thumb.bytes))
        }
        val staged = ProgressPhotoFiles.stageImport(context, photos)
        try {
            val doneJson = root.optJSONArray("nativePlanDone") ?: JSONArray()
            val done = (0 until doneJson.length()).map { doneJson.optString(it) }.filter(String::isNotBlank).toSet()
            AscendStore.restoreImportedData(
                context, state, staged.photos, root.optJSONObject("plans"), root.optJSONObject("nativeChats"),
                root.optJSONObject("nativeGroups"), root.optString("nativePlanJson").takeIf(String::isNotBlank),
                done, root.optString("nativePlanProposalJson").takeIf(String::isNotBlank),
                if (root.has("nativeSharedMemory")) root.optBoolean("nativeSharedMemory") else null,
                root.optString("nativeClientId").takeIf(String::isNotBlank),
                root.optJSONObject("nativeAutonomous")?.toString(),
                root.optJSONObject("nativeMentorSettings")?.toString()
            )
            staged.swap.commit()
        } catch (e: Exception) {
            staged.swap.rollback()
            throw e
        }
    }

    private data class Img(val bytes: ByteArray, val mime: String, val extension: String)
    private fun decode(url: String): Img {
        val m = Regex("^data:(image/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$").matchEntire(url)
            ?: throw IllegalArgumentException("Неподдерживаемый формат фотографии в резервной копии.")
        val bytes = try { Base64.decode(m.groupValues[2], Base64.DEFAULT) } catch (_: Exception) {
            throw IllegalArgumentException("Не удалось прочитать фото из резервной копии.")
        }
        require(bytes.isNotEmpty()) { "Пустая фотография в резервной копии." }
        val ext = when (m.groupValues[1]) { "image/png" -> "png"; "image/webp" -> "webp"; else -> "jpg" }
        return Img(bytes, m.groupValues[1], ext)
    }

    private fun checkImage(image: Img) {
        val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(image.bytes, 0, image.bytes.size, opts)
        require(opts.outWidth > 0 && opts.outHeight > 0) { "Повреждённое изображение в резервной копии." }
        when (image.mime) {
            "image/jpeg" -> require(image.bytes.size >= 3 && image.bytes[0] == 0xFF.toByte() && image.bytes[1] == 0xD8.toByte())
            "image/png" -> require(image.bytes.size >= 8 && image.bytes[0] == 0x89.toByte() && image.bytes[1] == 0x50.toByte())
            "image/webp" -> require(image.bytes.size >= 12 && String(image.bytes, 0, 4, Charsets.US_ASCII) == "RIFF" && String(image.bytes, 8, 4, Charsets.US_ASCII) == "WEBP")
        }
    }

    private fun validateState(state: JSONObject) {
        state.optJSONObject("profile")?.let { require(it.optString("nickname", "Ascender").length <= 64) }
        state.optJSONObject("streak")?.let { require(it.optInt("current", 0) >= 0 && it.optInt("best", 0) >= 0) }
        state.optJSONObject("stats")?.let { s -> listOf("tasks", "guides", "perfect", "photos").forEach { require(s.optInt(it, 0) >= 0) } }
        state.optJSONArray("history")?.let { a ->
            require(a.length() <= 5000)
            for (i in 0 until a.length()) {
                val h = a.optJSONObject(i)
                require(h != null && h.optDouble("xp", Double.NaN).isFinite() && (h.has("ts") || h.has("timestamp")))
            }
        }
        state.optJSONArray("favorites")?.let { a -> for (i in 0 until a.length()) require(a.opt(i) is String) }
        val lang = state.optJSONObject("settings")?.optString("language").orEmpty()
        require(lang.isBlank() || lang == "ru" || lang == "en")
    }

    private fun dataUrl(bytes: ByteArray): String = "data:image/jpeg;base64," + Base64.encodeToString(bytes, Base64.NO_WRAP)

    private fun buildHistory(history: List<HistoryItem>): JSONArray = JSONArray().apply {
        history.take(5000).forEach { h ->
            put(JSONObject().put("ts", h.timestamp)
                .put("date", h.date.ifBlank { SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(h.timestamp)) })
                .put("type", h.type).put("title", h.title).put("xp", h.xp).put("ref", h.ref))
        }
    }

    private fun buildDayStats(history: List<HistoryItem>): JSONObject = JSONObject().apply {
        history.groupBy { it.date.ifBlank { SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(it.timestamp)) } }
            .forEach { (date, items) ->
                put(date, JSONObject().put("xp", items.sumOf { it.xp })
                    .put("tasks", items.count { it.type == "task" || it.type == "planTask" })
                    .put("guides", items.count { it.type == "guide" }))
            }
    }

    private fun planBucket(raw: String): JSONObject {
        val plans = JSONObject()
        val p = try { JSONObject(raw).takeIf { it.length() > 0 } } catch (_: Exception) { null }
        if (p == null) return JSONObject().put("activePlanId", JSONObject.NULL).put("plans", plans).put("proposals", JSONObject())
        val id = p.optString("id").ifBlank { "native-active-plan" }
        p.put("id", id)
        plans.put(id, p)
        val active = p.optString("status", "active") in setOf("active", "paused")
        return JSONObject().put("activePlanId", if (active) id else JSONObject.NULL).put("plans", plans).put("proposals", JSONObject())
    }
}
