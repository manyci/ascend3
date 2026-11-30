package com.manyci.ascend

import android.os.Bundle
import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import kotlinx.coroutines.launch
import kotlinx.coroutines.delay
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = android.graphics.Color.rgb(7, 7, 9)
        window.navigationBarColor = android.graphics.Color.rgb(7, 7, 9)
        setContent { AscendApp() }
    }
}

@androidx.compose.runtime.Composable
private fun AscendApp() {
    val context = androidx.compose.ui.platform.LocalContext.current
    val scope = rememberCoroutineScope()
    val catalog = remember { AscendStore.loadCatalog(context) }
    val snapshot by AscendStore.observe(context, catalog).collectAsState(initial = AppSnapshot())
    var route by rememberSaveable { mutableStateOf("home") }
    var selectedGuideId by rememberSaveable { mutableStateOf("") }
    var practiceGuideId by rememberSaveable { mutableStateOf("") }
    var selectedThreadId by rememberSaveable { mutableStateOf("barrett") }
    var selectedThreadMentors by rememberSaveable { mutableStateOf(listOf("barrett")) }
    var selectedThreadName by rememberSaveable { mutableStateOf("Barrett") }
    var planGoal by rememberSaveable { mutableStateOf("") }
    var chatSending by rememberSaveable { mutableStateOf(false) }
    var autoSending by rememberSaveable { mutableStateOf(false) }
    var chatDraft by rememberSaveable { mutableStateOf("") }
    var photoSaving by rememberSaveable { mutableStateOf(false) }
    var photoSaveError by rememberSaveable { mutableStateOf<String?>(null) }
    var notice by remember { mutableStateOf<String?>(null) }

    val createBackupLauncher = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri ->
        if (uri != null) scope.launch {
            try {
                val json = AscendBackup.exportBackup(context, snapshot)
                withContext(Dispatchers.IO) {
                    val stream = context.contentResolver.openOutputStream(uri)
                        ?: throw IllegalStateException("Не удалось создать файл резервной копии.")
                    stream.bufferedWriter(Charsets.UTF_8).use { it.write(json) }
                }
                notice = "Резервная копия сохранена"
            } catch (e: Exception) { notice = e.message ?: "Не удалось создать резервную копию" }
        }
    }
    val notificationPermissionLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) {
            scope.launch {
                AscendStore.updateToggle(context, "notifications", true)
                AscendReminderScheduler.schedule(context, snapshot.notificationTime)
                notice = "Ежедневные напоминания включены"
            }
        } else {
            scope.launch { AscendStore.updateToggle(context, "notifications", false) }
            notice = "Разрешение на уведомления не выдано"
        }
    }

    val importBackupLauncher = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) scope.launch {
            try {
                val raw = withContext(Dispatchers.IO) {
                    context.contentResolver.openInputStream(uri)?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }
                        ?: throw IllegalStateException("Не удалось открыть файл резервной копии.")
                }
                AscendBackup.importBackup(context, raw)
                AscendStore.ensureToday(context, catalog)
                route = "home"
                notice = "Резервная копия восстановлена"
            } catch (e: Exception) { notice = e.message ?: "Не удалось восстановить резервную копию" }
        }
    }

    LaunchedEffect(Unit) {
        AscendStore.ensureToday(context, catalog)
        AscendStore.ensureClientId(context)
        AscendStore.refreshPlanLifecycle(context)
        val notificationPrefs = AscendStore.notificationPrefs(context)
        if (notificationPrefs.first) AscendReminderScheduler.schedule(context, notificationPrefs.second)
        else AscendReminderScheduler.cancel(context)
    }

    val selectedGuide = catalog.guides.firstOrNull { it.id == selectedGuideId }
    val practiceGuide = catalog.guides.firstOrNull { it.id == practiceGuideId }

    fun openGuide(id: String) {
        selectedGuideId = id
        route = "guide"
    }
    fun openPractice(id: String) {
        practiceGuideId = id
        route = "practice"
    }
    fun openThread(id: String, mentors: List<String>, name: String) {
        selectedThreadId = id
        selectedThreadMentors = mentors
        selectedThreadName = name
        route = "chatThread"
    }
    fun goBack() {
        route = when (route) {
            "guide" -> "guides"
            "practice" -> "guide"
            "photos" -> "progress"
            "achievements" -> "progress"
            "chatThread" -> "chat"
            "plan" -> if (selectedThreadId.isNotBlank()) "chatThread" else "home"
            "settings" -> "profile"
            else -> "home"
        }
    }


    suspend fun performChatSend(
        text: String,
        image: ImagePayload? = null,
        existingMessage: ChatMessage? = null,
        retryTargets: List<String>? = null
    ): Boolean {
        if (chatSending) return false
        val allMessages = AscendStore.readChatMessages(snapshot.chatJson, selectedThreadId)
        val targetIndex = existingMessage?.let { target -> allMessages.indexOfFirst { it.id == target.id } } ?: -1
        if (existingMessage != null && targetIndex < 0) {
            notice = "Сообщение уже недоступно в этой переписке."
            return false
        }
        if (existingMessage?.hasAttachment == true) {
            notice = "Повторная отправка фото недоступна после закрытия чата. Прикрепи изображение заново."
            return false
        }
        val cleanText = text.trim().take(1500)
        if (cleanText.isEmpty() && image == null) {
            notice = "Напиши сообщение или прикрепи фотографию."
            return false
        }
        val history = if (existingMessage == null) allMessages else allMessages.take(targetIndex)
        val preservedReplies = if (retryTargets.isNullOrEmpty() || existingMessage == null) emptyList() else {
            allMessages.drop(targetIndex + 1).filter {
                it.role == "assistant" && it.replyToId == existingMessage.id && it.sender !in retryTargets
            }
        }
        chatSending = true
        try {
            val client = snapshot.clientId.ifBlank { AscendStore.ensureClientId(context) }
            val result = AscendApi.sendChat(
                context = context,
                clientId = client,
                language = snapshot.language,
                nickname = snapshot.nickname,
                threadId = selectedThreadId,
                mentors = selectedThreadMentors,
                history = history,
                text = cleanText,
                image = image,
                allowCloudflareFallback = snapshot.cloudflareFallback,
                sharedMemory = snapshot.sharedMemory,
                groupName = selectedThreadName,
                activePlans = org.json.JSONArray().apply {
                    snapshot.dailyTasks.take(6).forEach { task ->
                        put(org.json.JSONObject()
                            .put("id", task.id.take(40))
                            .put("title", task.title.take(100))
                            .put("category", task.category.take(32))
                            .put("progressText", if (task.done) "done" else "pending"))
                    }
                },
                existingMessageId = existingMessage?.id,
                retryTargets = retryTargets,
                preservedReplies = preservedReplies
            )
            val error = result.exceptionOrNull()
            if (error != null) {
                AscendStore.markChatError(context, selectedThreadId, error.message ?: "Не удалось получить ответ")
                notice = error.message ?: "Не удалось получить ответ"
            }
            return error == null
        } finally {
            chatSending = false
        }
    }


    suspend fun maybeSendAutonomousTurn(threadId: String, mentors: List<String>, expectedUserMessageId: String) {
        if (mentors.size !in 2..3 || route != "chatThread" || threadId != selectedThreadId) return
        val initialSnapshot = AscendStore.currentSnapshot(context, catalog)
        var config = AscendStore.currentAutonomousConfig(initialSnapshot.autonomousJson, threadId)
        if (!config.enabled) return
        val idleMs = when (config.frequency) { "rare" -> 28_000L; "active" -> 7_000L; else -> 14_000L }
        val cooldownMs = when (config.frequency) { "rare" -> 90_000L; "active" -> 22_000L; else -> 45_000L }
        delay(idleMs)
        if (route != "chatThread" || selectedThreadId != threadId || chatDraft.isNotBlank() || chatSending || autoSending) return
        val now = System.currentTimeMillis()
        if (config.lastAt > 0 && now - config.lastAt < cooldownMs) {
            delay(cooldownMs - (now - config.lastAt))
        }
        if (route != "chatThread" || selectedThreadId != threadId || chatDraft.isNotBlank() || chatSending || autoSending) return
        val fresh = AscendStore.currentSnapshot(context, catalog)
        config = AscendStore.currentAutonomousConfig(fresh.autonomousJson, threadId)
        if (!config.enabled) return
        val messages = AscendStore.readChatMessages(fresh.chatJson, threadId)
        if (messages.lastOrNull()?.status != "sent") return
        val userIndex = messages.indexOfLast { it.role == "user" }
        if (userIndex < 0 || messages[userIndex].id != expectedUserMessageId || messages[userIndex].status != "sent") return
        val userText = messages[userIndex].text.lowercase()
        if (listOf("только один", "пусть ответит только", "ответь один", "only one", "just one mentor", "no other mentor").any { it in userText }) return
        val trailing = messages.drop(userIndex + 1).filter { it.role == "assistant" }
        val maxAi = if (mentors.size >= 3) 4 else 3
        val autonomousCount = trailing.count { it.autonomous }
        if (trailing.size >= maxAi || autonomousCount >= 2) return
        val seen = trailing.map { it.sender }.filter { it in mentors }.toSet()
        val unseen = mentors.filter { it !in seen }
        val lastSpeaker = trailing.lastOrNull { it.sender in mentors }?.sender
        val speaker = unseen.firstOrNull() ?: run {
            val index = mentors.indexOf(lastSpeaker)
            mentors.getOrNull(if (index < 0) 0 else (index + 1) % mentors.size) ?: mentors.first()
        }
        val focus = if (autonomousCount >= 1) "check_in_user" else when (speaker) {
            "chico" -> "compare"
            "sean" -> "refine"
            else -> "disagree"
        }
        if (route != "chatThread" || selectedThreadId != threadId || chatDraft.isNotBlank()) return
        autoSending = true
        try {
            val result = AscendApi.sendAutonomousReply(
                clientId = fresh.clientId.ifBlank { AscendStore.ensureClientId(context) },
                language = fresh.language,
                nickname = fresh.nickname,
                threadId = threadId,
                mentors = mentors,
                groupName = selectedThreadName,
                history = messages,
                preferredSpeaker = speaker,
                focus = focus,
                allowCloudflareFallback = fresh.cloudflareFallback
            )
            result.getOrNull()?.let { reply ->
                if (route == "chatThread" && selectedThreadId == threadId && chatDraft.isBlank()) {
                    val latest = AscendStore.currentSnapshot(context, catalog)
                    val latestMessages = AscendStore.readChatMessages(latest.chatJson, threadId)
                    if (latestMessages.lastOrNull { it.role == "user" }?.id == expectedUserMessageId &&
                        latestMessages.none { it.id == reply.id }) {
                        AscendStore.saveChatMessages(context, threadId, latestMessages + reply)
                        AscendStore.recordAutonomousTurn(context, threadId, focus)
                    }
                }
            }
        } catch (_: Exception) {
            // Autonomous turns are optional; regular chat remains available if one fails.
        } finally {
            autoSending = false
        }
    }

    BackHandler(enabled = route !in setOf("home", "guides", "chat", "progress", "profile")) {
        goBack()
    }

    val activeTab = when (route) {
        "guide" -> "guides"
        "practice" -> "guides"
        "photos" -> "progress"
        "achievements" -> "progress"
        "chatThread" -> "chat"
        "plan" -> if (selectedThreadId.isNotBlank()) "chat" else "home"
        "settings" -> "profile"
        else -> route
    }

    AscendTheme(light = snapshot.theme == "light") {
    AscendScaffold(
        selectedTab = activeTab,
        onSelectTab = { tab -> route = tab },
        notice = notice,
        onNoticeDismiss = { notice = null }
    ) {
        when (route) {
            "home" -> HomeScreen(
                snapshot = snapshot,
                onOpenGuide = ::openGuide,
                onOpenPlan = { selectedThreadId = ""; route = "plan" },
                onOpenTasks = { route = "guides" },
                onToggleTask = { task -> scope.launch {
                    AscendStore.toggleDailyTask(context, task)
                    notice = "+ " + task.xp + " XP"
                } }
            )
            "guides" -> GuidesScreen(
                catalog = catalog,
                favorites = snapshot.favorites,
                studied = snapshot.studied,
                onOpenGuide = ::openGuide,
                onToggleFavorite = { id -> scope.launch { AscendStore.toggleFavorite(context, id) } }
            )
            "guide" -> if (selectedGuide != null) GuideDetailScreen(
                guide = selectedGuide,
                isFavorite = selectedGuide.id in snapshot.favorites,
                isStudied = selectedGuide.id in snapshot.studied,
                onBack = { route = "guides" },
                onPractice = { openPractice(selectedGuide.id) },
                onFavorite = { scope.launch { AscendStore.toggleFavorite(context, selectedGuide.id) } },
                onStudy = { scope.launch {
                    AscendStore.studyGuide(context, selectedGuide)
                    notice = "Гайд отмечен как изученный"
                } }
            ) else EmptyScreen("Гайд не найден", onBack = { route = "guides" })
            "practice" -> if (practiceGuide != null) {
                val routine = remember(practiceGuide.id) { AscendStore.loadPracticeRoutine(context, practiceGuide.id) }
                val resume = snapshot.practiceResume?.takeIf { it.guideId == practiceGuide.id }
                PracticeScreen(
                    guide = practiceGuide,
                    routine = routine,
                    stats = snapshot.practiceStats[practiceGuide.id] ?: PracticeStats(),
                    resume = resume,
                    onBack = { route = "guide" },
                    onSaveResume = { value -> scope.launch { AscendStore.savePracticeResume(context, value) } },
                    onClearResume = { scope.launch { AscendStore.clearPracticeResume(context, practiceGuide.id) } },
                    onFinish = { elapsed ->
                        scope.launch {
                            AscendStore.recordPracticeComplete(context, practiceGuide.id, elapsed)
                            AscendStore.studyGuide(context, practiceGuide)
                            route = "guide"
                            notice = "Практика завершена"
                        }
                    }
                )
            } else EmptyScreen("Практика не найдена", onBack = { route = "guides" })
            "chat" -> ChatListScreen(
                snapshot = snapshot,
                onOpenThread = ::openThread,
                onCreateGroup = { name, mentors ->
                    val id = "grp_" + java.util.UUID.randomUUID().toString().replace("-", "").take(12)
                    scope.launch { AscendStore.saveGroup(context, id, name, mentors) }
                    openThread(id, mentors, name)
                }
            )
            "chatThread" -> ChatThreadScreen(
                snapshot = snapshot,
                threadId = selectedThreadId,
                title = selectedThreadName,
                mentors = selectedThreadMentors,
                onBack = { route = "chat" },
                onOpenPlan = { route = "plan" },
                sending = chatSending,
                autoThinking = autoSending,
                autonomousConfig = AscendStore.currentAutonomousConfig(snapshot.autonomousJson, selectedThreadId),
                onAutonomousConfigChange = { config ->
                    scope.launch { AscendStore.saveAutonomousConfig(context, selectedThreadId, config) }
                },
                onDraftChanged = { chatDraft = it },
                onSend = { text, image ->
                    chatDraft = ""
                    scope.launch {
                        val threadId = selectedThreadId
                        val groupMentors = selectedThreadMentors
                        val ok = performChatSend(text, image)
                        if (ok && groupMentors.size >= 2) {
                            val latest = AscendStore.currentSnapshot(context, catalog)
                            val lastUser = AscendStore.readChatMessages(latest.chatJson, threadId).lastOrNull { it.role == "user" }
                            if (lastUser != null) scope.launch { maybeSendAutonomousTurn(threadId, groupMentors, lastUser.id) }
                        }
                    }
                },
                onRetry = { message -> scope.launch {
                    val ok = performChatSend(
                        message.text,
                        existingMessage = message,
                        retryTargets = message.failedTargets.takeIf { it.isNotEmpty() }
                    )
                    if (ok && selectedThreadMentors.size >= 2) {
                        val threadId = selectedThreadId
                        val groupMentors = selectedThreadMentors
                        val latest = AscendStore.currentSnapshot(context, catalog)
                        val lastUser = AscendStore.readChatMessages(latest.chatJson, threadId).lastOrNull { it.role == "user" }
                        if (lastUser != null) scope.launch { maybeSendAutonomousTurn(threadId, groupMentors, lastUser.id) }
                    }
                } },
                onEdit = { message, text -> scope.launch { performChatSend(text, existingMessage = message) } },
                onRegenerate = { assistant ->
                    scope.launch {
                        val messages = AscendStore.readChatMessages(snapshot.chatJson, selectedThreadId)
                        val assistantIndex = messages.indexOfFirst { it.id == assistant.id }
                        val userMessage = if (assistantIndex > 0) {
                            messages.take(assistantIndex).lastOrNull { it.role == "user" }
                        } else null
                        if (userMessage == null) notice = "Не найден исходный запрос для перегенерации."
                        else performChatSend(userMessage.text, existingMessage = userMessage)
                    }
                }
            )
            "plan" -> PlanScreen(
                snapshot = snapshot,
                goal = planGoal,
                proposalJson = snapshot.pendingPlanProposalJson,
                onApproveProposal = { scope.launch {
                    AscendStore.approvePlanProposal(context)
                    notice = "Предложение плана принято"
                } },
                onDiscardProposal = { scope.launch {
                    AscendStore.discardPlanProposal(context)
                    notice = "Предложение отклонено"
                } },
                onGoalChange = { planGoal = it },
                onGenerate = { goal, mentors, preferences ->
                    scope.launch {
                        notice = "Составляем твой 30-дневный план…"
                        val client = snapshot.clientId.ifBlank { AscendStore.ensureClientId(context) }
                        val history = AscendStore.readChatMessages(snapshot.chatJson, selectedThreadId)
                        val result = AscendApi.generatePlan(
                            clientId = client,
                            language = snapshot.language,
                            goal = goal,
                            mentors = mentors,
                            preferences = preferences,
                            conversation = history
                        )
                        result.onSuccess {
                            AscendStore.savePlanProposal(context, it.toString(), "new")
                            planGoal = ""
                            notice = "Черновик плана готов. Проверь его и подтверди активацию."
                        }.onFailure { notice = it.message ?: "Не удалось создать план" }
                    }
                },
                onRevise = { change, mentors, addMentors, preferences ->
                    scope.launch {
                        val base = try { org.json.JSONObject(snapshot.planJson) } catch (_: Exception) { null }
                        if (base == null) {
                            notice = "Нет плана для изменений"
                        } else {
                            notice = "Обновляем твой план…"
                            val currentDay = base.optInt("currentDay", 1).coerceIn(1, 30)
                            val existingMentorArray = base.optJSONArray("participatingMentorIds") ?: org.json.JSONArray()
                            val requestMentors = if (mentors.isNotEmpty()) mentors else
                                (0 until existingMentorArray.length()).map { existingMentorArray.optString(it) }
                            val result = AscendApi.revisePlan(
                                clientId = snapshot.clientId.ifBlank { AscendStore.ensureClientId(context) },
                                language = snapshot.language,
                                basePlan = base,
                                changeRequest = change,
                                mentors = requestMentors.distinct(),
                                currentDay = currentDay,
                                preferences = preferences,
                                addMentors = addMentors
                            )
                            result.onSuccess {
                                AscendStore.savePlanProposal(context, it.toString(), "revise", mentors, addMentors)
                                notice = "Предложение изменений готово. Подтверди его, чтобы применить."
                            }.onFailure { notice = it.message ?: "Не удалось обновить план" }
                        }
                    }
                },
                onToggleTask = { id -> scope.launch { AscendStore.togglePlanTask(context, id) } },
                onPause = { scope.launch { AscendStore.pausePlan(context) } },
                onResume = { scope.launch { AscendStore.resumePlan(context) } },
                onBack = ::goBack
            )
            "progress" -> ProgressScreen(
                snapshot = snapshot,
                onOpenPlan = { selectedThreadId = ""; route = "plan" },
                onOpenPhotos = { route = "photos" },
                onOpenAchievements = { route = "achievements" }
            )
            "achievements" -> AchievementsScreen(
                snapshot = snapshot,
                onBack = { route = "progress" }
            )
            "photos" -> ProgressPhotosScreen(
                snapshot = snapshot,
                saving = photoSaving,
                saveError = photoSaveError,
                onBack = { route = "progress" },
                onAddPhoto = { uri, label, note ->
                    scope.launch {
                        photoSaving = true
                        photoSaveError = null
                        var names: Pair<String, String>? = null
                        try {
                            val id = "p" + System.currentTimeMillis().toString(36) +
                                java.util.UUID.randomUUID().toString().replace("-", "").take(6)
                            names = ProgressPhotoFiles.save(context, uri, id)
                            AscendStore.addProgressPhoto(
                                context,
                                ProgressPhoto(
                                    id = id,
                                    timestamp = System.currentTimeMillis(),
                                    label = label,
                                    note = note,
                                    fullName = names.first,
                                    thumbName = names.second
                                )
                            )
                            notice = "Фото сохранено на устройстве"
                        } catch (e: Exception) {
                            names?.let { ProgressPhotoFiles.delete(context, it.first, it.second) }
                            photoSaveError = e.message ?: "Не удалось сохранить фото"
                            notice = photoSaveError
                        } finally {
                            photoSaving = false
                        }
                    }
                },
                onDeletePhoto = { photo ->
                    scope.launch {
                        AscendStore.removeProgressPhoto(context, photo.id)
                        ProgressPhotoFiles.delete(context, photo)
                        notice = "Фото удалено"
                    }
                }
            )
            "profile" -> ProfileScreen(
                snapshot = snapshot,
                onOpenSettings = { route = "settings" },
                onSaveNickname = { value -> scope.launch { AscendStore.updateNickname(context, value) } },
                onOpenAchievements = { route = "achievements" }
            )
            "settings" -> SettingsScreen(
                snapshot = snapshot,
                onBack = { route = "profile" },
                onSetTheme = { value -> scope.launch { AscendStore.updateSetting(context, "theme", value) } },
                onSetLanguage = { value -> scope.launch { AscendStore.updateSetting(context, "language", value) } },
                onToggle = { key, value -> scope.launch { AscendStore.updateToggle(context, key, value) } },
                onSetNotifications = { enabled ->
                    if (!enabled) {
                        scope.launch {
                            AscendStore.updateToggle(context, "notifications", false)
                            AscendReminderScheduler.cancel(context)
                        }
                    } else if (Build.VERSION.SDK_INT >= 33 &&
                        ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
                    ) {
                        notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                    } else {
                        scope.launch {
                            AscendStore.updateToggle(context, "notifications", true)
                            AscendReminderScheduler.schedule(context, snapshot.notificationTime)
                            notice = "Ежедневные напоминания включены"
                        }
                    }
                },
                onSetNotificationTime = { time ->
                    scope.launch {
                        AscendStore.updateNotificationTime(context, time)
                        if (snapshot.notificationsEnabled) AscendReminderScheduler.schedule(context, time)
                    }
                },
                onTestNotification = {
                    if (Build.VERSION.SDK_INT >= 33 &&
                        ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
                    ) notice = "Сначала включи ежедневное напоминание и разреши уведомления."
                    else AscendReminderScheduler.showTest(context)
                },
                onExport = {
                    createBackupLauncher.launch("ascend-backup-" + AscendStore.todayKey() + ".json")
                },
                onImport = {
                    importBackupLauncher.launch(arrayOf("application/json", "text/plain"))
                },
                onErase = {
                    scope.launch {
                        AscendStore.clearAll(context)
                        AscendReminderScheduler.cancel(context)
                        AscendStore.ensureToday(context, catalog)
                        AscendStore.ensureClientId(context)
                        val notificationPrefs = AscendStore.notificationPrefs(context)
                        if (notificationPrefs.first) AscendReminderScheduler.schedule(context, notificationPrefs.second)
                        else AscendReminderScheduler.cancel(context)
                        route = "home"
                        notice = "Локальные данные очищены"
                    }
                }
            )
            else -> EmptyScreen("Раздел не найден", onBack = ::goBack)
        }
    }
    }
}
