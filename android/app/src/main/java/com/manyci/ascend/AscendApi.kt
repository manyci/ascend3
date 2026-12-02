package com.manyci.ascend

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID

internal data class ImagePayload(
    val mimeType: String,
    val dataBase64: String,
    val sizeBytes: Int,
    val name: String = "image.jpg"
)

internal object AscendApi {
    private const val BASE_URL = "https://ascend3-five.vercel.app"
    private const val CONNECT_TIMEOUT = 15_000
    private const val READ_TIMEOUT = 75_000

    suspend fun sendChat(
        context: Context,
        clientId: String,
        language: String,
        nickname: String,
        threadId: String,
        mentors: List<String>,
        history: List<ChatMessage>,
        text: String,
        image: ImagePayload? = null,
        allowCloudflareFallback: Boolean = false,
        sharedMemory: Boolean = true,
        groupName: String? = null,
        activePlans: JSONArray = JSONArray(),
        existingMessageId: String? = null,
        retryTargets: List<String>? = null,
        preservedReplies: List<ChatMessage> = emptyList(),
        cultureMode: String = "standard",
        mentorSettings: JSONObject = JSONObject(AscendStore.DEFAULT_MENTOR_SETTINGS_JSON)
    ): Result<List<ChatMessage>> = withContext(Dispatchers.IO) {
        runCatching {
            val cleanText = text.trim().take(1500)
            require(cleanText.isNotEmpty() || image != null) { "Напиши сообщение или прикрепи фотографию." }
            require(mentors.isNotEmpty() && mentors.all { it in setOf("barrett", "chico", "sean") }) {
                "Выбери действующих AI-наставников."
            }
            val localId = existingMessageId?.takeIf(String::isNotBlank)
                ?: ("msg_" + UUID.randomUUID().toString().replace("-", ""))
            if (image != null) {
                require(image.sizeBytes in 1..3_000_000) { "Размер изображения превышает лимит ASCEND." }
                require(image.mimeType in setOf("image/jpeg", "image/png", "image/webp")) { "Формат изображения не поддерживается." }
            }
            val outgoing = ChatMessage(localId, "user", cleanText, "user", System.currentTimeMillis(), "sending", image != null)
            val pending = history + outgoing + preservedReplies
            AscendStore.saveChatMessages(context, threadId, pending)

            val request = JSONObject()
                .put("clientId", clientId)
                .put("lang", language)
                .put("message", cleanText)
                .put("profile", JSONObject().put("nickname", nickname.take(32)))
                .put("messages", historyForApi(history, threadId))
                .put("activePlans", activePlans)
                .put("cultureMode", if (cultureMode == "looksmaxxing") "looksmaxxing" else "standard")

            if (mentors.size == 1) {
                val mentor = mentors.first()
                request.put("memorySummary", "")
                request.put("updateSummary", sharedMemory)
                when (mentor) {
                    "barrett" -> request.put("barrettSettings", mentorSettings.optJSONObject("barrett")?.let { JSONObject(it.toString()) }
                        ?: JSONObject(AscendStore.DEFAULT_MENTOR_SETTINGS_JSON).getJSONObject("barrett"))
                    "chico" -> request.put("chicoSettings", mentorSettings.optJSONObject("chico")?.let { JSONObject(it.toString()) }
                        ?: JSONObject(AscendStore.DEFAULT_MENTOR_SETTINGS_JSON).getJSONObject("chico"))
                    "sean" -> request.put("seanSettings", mentorSettings.optJSONObject("sean")?.let { JSONObject(it.toString()) }
                        ?: JSONObject(AscendStore.DEFAULT_MENTOR_SETTINGS_JSON).getJSONObject("sean"))
                }
            } else {
                request.put("routingMode", if (retryTargets.isNullOrEmpty()) "auto" else "retry")
                if (!retryTargets.isNullOrEmpty()) {
                    request.put("targets", JSONArray(retryTargets))
                }
                if (threadId.startsWith("grp_")) {
                    val targets = JSONArray()
                    mentors.forEach { targets.put(it) }
                    request.put("allowedTargets", targets)
                    if (!groupName.isNullOrBlank()) request.put("groupName", groupName.take(48))
                }
                mentors.forEach { mentor ->
                    when (mentor) {
                        "barrett" -> request.put("barrettSettings", mentorSettings.optJSONObject("barrett")?.let { JSONObject(it.toString()) }
                            ?: JSONObject(AscendStore.DEFAULT_MENTOR_SETTINGS_JSON).getJSONObject("barrett"))
                        "chico" -> request.put("chicoSettings", mentorSettings.optJSONObject("chico")?.let { JSONObject(it.toString()) }
                            ?: JSONObject(AscendStore.DEFAULT_MENTOR_SETTINGS_JSON).getJSONObject("chico"))
                        "sean" -> request.put("seanSettings", mentorSettings.optJSONObject("sean")?.let { JSONObject(it.toString()) }
                            ?: JSONObject(AscendStore.DEFAULT_MENTOR_SETTINGS_JSON).getJSONObject("sean"))
                    }
                }
            }

            if (image != null) {
                request.put("image", JSONObject()
                    .put("mimeType", image.mimeType)
                    .put("dataBase64", image.dataBase64))
                request.put("explicitConsent", true)
            } else {
                request.put("allowCloudflareFallback", allowCloudflareFallback)
            }

            val endpoint = when (mentors.size) {
                1 -> "/api/" + mentors.first() + "/chat"
                2 -> "/api/duo/chat"
                else -> "/api/trio/chat"
            }
            val json = post(endpoint, clientId, request)
            val data = json.optJSONObject("data") ?: JSONObject()
            val failedTargets = if (mentors.size > 1) {
                val results = data.optJSONObject("results")
                val requested = data.optJSONArray("requestedTargets") ?: JSONArray().apply {
                    (retryTargets?.takeIf { it.isNotEmpty() } ?: mentors).forEach { put(it) }
                }
                (0 until requested.length()).map { requested.optString(it) }
                    .filter { mentor ->
                        val result = results?.optJSONObject(mentor)
                        val resultData = result?.optJSONObject("data")
                        !result?.optBoolean("ok", false).orFalse() || resultData?.optString("reply").isNullOrBlank()
                    }.distinct().take(3)
            } else emptyList()
            val replies = if (mentors.size == 1) {
                val reply = data.optString("reply")
                require(reply.isNotBlank()) { "Сервер не вернул ответ наставника." }
                listOf(ChatMessage(
                    "msg_" + UUID.randomUUID().toString().take(12),
                    "assistant", reply, mentors.first(), System.currentTimeMillis(),
                    replyToId = localId,
                    followUps = (data.optJSONArray("followUps")?.let { a -> (0 until a.length()).map { a.optString(it) } } ?: emptyList()).take(3),
                    emotion = data.optString("emotion", "neutral")
                ))
            } else {
                parseGroupReplies(data.opt("replies") ?: data.opt("results"), mentors)
            }
            require(replies.isNotEmpty() || failedTargets.isNotEmpty()) { "Сервер не вернул ответы наставников." }
            val failureNote = if (failedTargets.isNotEmpty()) {
                "Не ответили: " + failedTargets.joinToString(", ") { it.replaceFirstChar(Char::uppercase) }
            } else null
            val finalMessages = pending.map {
                if (it.id == localId) it.copy(
                    status = if (failedTargets.isEmpty()) "sent" else "error",
                    error = failureNote,
                    failedTargets = failedTargets
                ) else it
            } + replies.map { it.copy(replyToId = localId) }
            AscendStore.saveChatMessages(context, threadId, finalMessages)
            replies
        }
    }

    private fun Boolean?.orFalse(): Boolean = this == true

    private fun historyForApi(history: List<ChatMessage>, threadId: String): JSONArray {
        val group = threadId == "duo" || threadId == "trio" || threadId.startsWith("grp_")
        val max = if (group) 16 else 12
        val out = JSONArray()
        history.filter { it.status == "sent" && (it.role == "user" || it.role == "assistant") }
            .takeLast(max)
            .forEach { message ->
                val messageText = when {
                    message.text.isNotBlank() && message.hasAttachment -> "[Прикреплено фото] " + message.text
                    message.text.isNotBlank() -> message.text
                    message.hasAttachment -> "[Пользователь отправил фото]"
                    else -> ""
                }
                if (messageText.isBlank()) return@forEach
                val item = JSONObject()
                    .put("role", message.role)
                    .put("text", messageText.take(1000))
                if (group && message.role == "assistant" && message.sender in setOf("barrett", "chico", "sean")) {
                    item.put("sender", message.sender)
                }
                out.put(item)
            }
        return out
    }

    private fun parseGroupReplies(raw: Any?, mentors: List<String>): List<ChatMessage> {
        val output = mutableListOf<ChatMessage>()
        val rows = when (raw) {
            is JSONArray -> (0 until raw.length()).mapNotNull { raw.optJSONObject(it) }
            is JSONObject -> {
                val arr = raw.optJSONArray("replies") ?: raw.optJSONArray("items")
                if (arr != null) (0 until arr.length()).mapNotNull { arr.optJSONObject(it) }
                else mentors.mapNotNull { mentor ->
                    val result = raw.optJSONObject(mentor) ?: return@mapNotNull null
                    if (!result.optBoolean("ok")) return@mapNotNull null
                    val data = result.optJSONObject("data") ?: return@mapNotNull null
                    JSONObject()
                        .put("mentorId", mentor)
                        .put("reply", data.optString("reply"))
                }
            }
            else -> emptyList()
        }
        rows.forEach { row ->
            val sender = row.optString("mentorId", row.optString("sender", row.optString("mentor")))
            val reply = row.optString("reply", row.optString("text"))
            if (reply.isNotBlank()) {
                output.add(ChatMessage(
                    "msg_" + UUID.randomUUID().toString().take(12),
                    "assistant", reply, sender.ifBlank { mentors.first() }, System.currentTimeMillis(),
                    replyToId = row.optString("replyToId").takeIf(String::isNotBlank),
                    followUps = (row.optJSONArray("followUps")?.let { a -> (0 until a.length()).map { a.optString(it) } } ?: emptyList()).take(3),
                    emotion = row.optString("emotion", "neutral"),
                    autonomous = row.optBoolean("autonomous", false)
                ))
            }
        }
        return output
    }


    suspend fun sendAutonomousReply(
        clientId: String,
        language: String,
        nickname: String,
        threadId: String,
        mentors: List<String>,
        groupName: String,
        history: List<ChatMessage>,
        preferredSpeaker: String,
        focus: String,
        allowCloudflareFallback: Boolean,
        cultureMode: String = "standard",
        mentorSettings: JSONObject = JSONObject(AscendStore.DEFAULT_MENTOR_SETTINGS_JSON)
    ): Result<ChatMessage?> = withContext(Dispatchers.IO) {
        runCatching {
            require(mentors.size in 2..3) { "Автономные ответы доступны только для групп." }
            require(preferredSpeaker in mentors) { "Наставник не входит в эту группу." }
            val body = JSONObject()
                .put("clientId", clientId)
                .put("lang", language)
                .put("profile", JSONObject().put("nickname", nickname.take(32)))
                .put("messages", historyForApi(history, threadId))
                .put("preferredSpeaker", preferredSpeaker)
                .put("focus", focus)
                .put("cultureMode", if (cultureMode == "looksmaxxing") "looksmaxxing" else "standard")
                .put("allowCloudflareFallback", allowCloudflareFallback)
            mentors.forEach { mentor ->
                when (mentor) {
                    "barrett" -> body.put("barrettSettings", mentorSettings.optJSONObject("barrett")?.let { JSONObject(it.toString()) } ?: JSONObject(AscendStore.DEFAULT_MENTOR_SETTINGS_JSON).getJSONObject("barrett"))
                    "chico" -> body.put("chicoSettings", mentorSettings.optJSONObject("chico")?.let { JSONObject(it.toString()) } ?: JSONObject(AscendStore.DEFAULT_MENTOR_SETTINGS_JSON).getJSONObject("chico"))
                    "sean" -> body.put("seanSettings", mentorSettings.optJSONObject("sean")?.let { JSONObject(it.toString()) } ?: JSONObject(AscendStore.DEFAULT_MENTOR_SETTINGS_JSON).getJSONObject("sean"))
                }
            }
            if (threadId.startsWith("grp_")) {
                body.put("allowedTargets", JSONArray(mentors))
                body.put("groupName", groupName.take(48))
            }
            val endpoint = if (mentors.size >= 3) "/api/trio/autonomous" else "/api/duo/autonomous"
            val response = post(endpoint, clientId, body)
            val data = response.optJSONObject("data") ?: JSONObject()
            if (data.optBoolean("skipped") || data.opt("reply") == null) return@runCatching null
            val reply = data.optJSONObject("reply") ?: return@runCatching null
            val messageText = reply.optString("reply").take(8000)
            if (messageText.isBlank()) return@runCatching null
            ChatMessage(
                id = "msg_" + UUID.randomUUID().toString().replace("-", "").take(12),
                role = "assistant",
                text = messageText,
                sender = reply.optString("sender", preferredSpeaker).takeIf { it in mentors } ?: preferredSpeaker,
                timestamp = System.currentTimeMillis(),
                status = "sent",
                replyToId = history.lastOrNull { it.role == "user" }?.id,
                followUps = reply.optJSONArray("followUps")?.let { values ->
                    (0 until values.length()).map { values.optString(it) }.filter(String::isNotBlank).take(3)
                } ?: emptyList(),
                emotion = reply.optString("emotion", "neutral"),
                autonomous = true
            )
        }
    }

    suspend fun generatePlan(
        clientId: String,
        language: String,
        goal: String,
        mentors: List<String>,
        preferences: JSONObject = JSONObject(),
        conversation: List<ChatMessage> = emptyList(),
        mode: String = "new",
        cultureMode: String = "standard"
    ): Result<JSONObject> = withContext(Dispatchers.IO) {
        runCatching {
            require(goal.trim().length >= 3) { "Опиши цель подробнее." }
            require(mentors.isNotEmpty()) { "Выбери хотя бы одного наставника." }
            val history = JSONArray()
            conversation.filter { it.status == "sent" }.takeLast(16).forEach {
                history.put(JSONObject().put("role", it.role).put("text", it.text.take(1000)))
            }
            val mentorArray = JSONArray()
            mentors.forEach { mentorArray.put(it) }
            val body = JSONObject()
                .put("clientId", clientId)
                .put("lang", language)
                .put("cultureMode", if (cultureMode == "looksmaxxing") "looksmaxxing" else "standard")
                .put("participatingMentorIds", mentorArray)
                .put("goalDescription", goal.trim().take(2500))
                .put("preferences", preferences)
                .put("images", JSONArray())
                .put("conversationContext", history)
                .put("mode", if (mode == "replace") "replace" else "new")
                .put("allowCloudflareFallback", false)
            val response = post("/api/plan/generate", clientId, body)
            val plan = response.optJSONObject("data")?.optJSONObject("plan")
                ?: throw IllegalStateException("Сервер не вернул персональный план.")
            require(plan.optJSONArray("days")?.length() == 30) {
                "План неполный: ожидалось 30 дней."
            }
            plan
        }
    }

    suspend fun revisePlan(
        clientId: String,
        language: String,
        basePlan: JSONObject,
        changeRequest: String,
        mentors: List<String>,
        currentDay: Int,
        preferences: JSONObject = JSONObject(),
        isActivePlanRevision: Boolean = true,
        addMentors: List<String> = emptyList(),
        cultureMode: String = "standard"
    ): Result<JSONObject> = withContext(Dispatchers.IO) {
        runCatching {
            require(changeRequest.trim().length >= 3) { "Опиши, что нужно изменить." }
            require(basePlan.optJSONArray("days")?.length() == 30) { "Не найден полный 30-дневный план." }
            val mentorArray = JSONArray()
            mentors.forEach { mentorArray.put(it) }
            val addArray = JSONArray()
            addMentors.forEach { addArray.put(it) }
            val body = JSONObject()
                .put("clientId", clientId)
                .put("lang", language)
                .put("cultureMode", if (cultureMode == "looksmaxxing") "looksmaxxing" else "standard")
                .put("participatingMentorIds", mentorArray)
                .put("addMentors", addArray)
                .put("isActivePlanRevision", isActivePlanRevision)
                .put("currentDay", currentDay.coerceIn(1, 30))
                .put("changeRequest", changeRequest.trim().take(2000))
                .put("preferences", preferences)
                .put("basePlan", basePlan)
                .put("images", JSONArray())
                .put("allowCloudflareFallback", false)
            val response = post("/api/plan/revise", clientId, body)
            val plan = response.optJSONObject("data")?.optJSONObject("plan")
                ?: throw IllegalStateException("Сервер не вернул обновлённый план.")
            require(plan.optJSONArray("days")?.length() == 30) { "Обновлённый план неполный." }
            plan
        }
    }

    private fun post(path: String, clientId: String, body: JSONObject): JSONObject {
        val connection = (URL(BASE_URL + path).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = CONNECT_TIMEOUT
            readTimeout = READ_TIMEOUT
            doOutput = true
            setRequestProperty("Content-Type", "application/json; charset=utf-8")
            setRequestProperty("Accept", "application/json")
            setRequestProperty("x-ascend-client", clientId)
        }
        return try {
            connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            val status = connection.responseCode
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val raw = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
            val result = try { JSONObject(raw) } catch (_: Exception) {
                throw IllegalStateException("Сервер ASCEND вернул некорректный ответ (HTTP $status).")
            }
            if (status !in 200..299 || !result.optBoolean("ok")) {
                val message = result.optJSONObject("error")?.optString("message")
                    ?.takeIf(String::isNotBlank)
                    ?: result.optString("message").takeIf(String::isNotBlank)
                    ?: "Ошибка ASCEND HTTP $status."
                throw IllegalStateException(message)
            }
            result
        } finally {
            connection.disconnect()
        }
    }
}
