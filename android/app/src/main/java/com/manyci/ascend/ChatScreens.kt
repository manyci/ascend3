package com.manyci.ascend

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.ChatBubble
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.FitnessCenter
import androidx.compose.material.icons.filled.Image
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
import coil.compose.AsyncImage
import java.io.ByteArrayOutputStream

@Composable
internal fun ChatListScreen(
    snapshot: AppSnapshot,
    onOpenThread: (String, List<String>, String) -> Unit,
    onCreateGroup: (String, List<String>) -> Unit
) {
    var showCreate by rememberSaveable { mutableStateOf(false) }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(11.dp)) {
        item {
            ScreenTitle(localizedUiText("AI-наставники"), "Персональные диалоги и совместные режимы", trailing = {
                IconButton(onClick = { showCreate = true }) { Icon(Icons.Filled.Add, null, tint = Orange) }
            })
            Spacer(Modifier.height(8.dp))
            Panel {
                Text(localizedUiText("Твои разговоры хранятся локально на устройстве."), color = Paper, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                Text(localizedUiText("Сообщения для ответа отправляются на сервер ASCEND и выбранному AI-провайдеру. Фото отправляются только после твоего отдельного согласия."), color = Muted, fontSize = 11.sp, lineHeight = 16.sp)
            }
        }
        item { SectionLabel(localizedUiText("ЛИЧНЫЕ НАСТАВНИКИ")) }
        item {
            ChatMentorCard("Barrett", "Стратегия, цели и дисциплина", chatAvatarUrl("barrett"), Orange) {
                onOpenThread("barrett", listOf("barrett"), "Barrett")
            }
        }
        item {
            ChatMentorCard("Chico", "Энергия, привычки и практичные решения", chatAvatarUrl("chico"), Blue) {
                onOpenThread("chico", listOf("chico"), "Chico")
            }
        }
        item {
            ChatMentorCard("Sean", "Стиль, подача и уверенность", chatAvatarUrl("sean"), Purple) {
                onOpenThread("sean", listOf("sean"), "Sean")
            }
        }
        item { SectionLabel(localizedUiText("ГРУППОВЫЕ РЕЖИМЫ")) }
        item {
            ChatMentorCard("Duo", "Barrett + Chico · два взгляда на задачу", SITE_ASSET + "/avatars/duo.jpg", Orange) {
                onOpenThread("duo", listOf("barrett", "chico"), "Duo")
            }
        }
        item {
            ChatMentorCard("Trio", "Barrett + Chico + Sean · общий разбор", SITE_ASSET + "/avatars/trio.jpg", Purple) {
                onOpenThread("trio", listOf("barrett", "chico", "sean"), "Trio")
            }
        }
        item {
            SectionLabel(localizedUiText("ИСТОРИЯ ДИАЛОГОВ"))
            val known = listOf("barrett" to "Barrett", "chico" to "Chico", "sean" to "Sean", "duo" to "Duo", "trio" to "Trio")
            val recent = known.filter { (id, _) -> AscendStore.readChatMessages(snapshot.chatJson, id).isNotEmpty() }
            if (recent.isEmpty()) {
                Text(localizedUiText("Пока нет сохранённых сообщений."), color = Muted, fontSize = 11.sp, modifier = Modifier.padding(top = 8.dp))
            } else recent.forEach { (id, name) ->
                val count = AscendStore.readChatMessages(snapshot.chatJson, id).size
                val mentors = when (id) {
                    "duo" -> listOf("barrett", "chico")
                    "trio" -> listOf("barrett", "chico", "sean")
                    else -> listOf(id)
                }
                Row(
                    Modifier.fillMaxWidth().clickable {
                        onOpenThread(id, mentors, name)
                    }.padding(vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    ChatHistoryAvatar(id, mentors)
                    Spacer(Modifier.width(10.dp))
                    Text(name, color = Paper, fontSize = 13.sp, modifier = Modifier.weight(1f))
                    Text(count.toString() + " сообщений", color = Muted, fontSize = 10.sp)
                }
            }
            val customGroups = try { org.json.JSONObject(snapshot.groupsJson) } catch (_: Exception) { org.json.JSONObject() }
            val groupKeys = customGroups.keys().asSequence().filter { it !in setOf("barrett", "chico", "sean", "duo", "trio") }.toList()
            groupKeys.forEach { id ->
                val meta = customGroups.optJSONObject(id) ?: org.json.JSONObject()
                val name = meta.optString("name", "Моя группа")
                val mentorsJson = meta.optJSONArray("mentors") ?: org.json.JSONArray()
                val mentors = (0 until mentorsJson.length()).map { mentorsJson.optString(it) }
                val count = AscendStore.readChatMessages(snapshot.chatJson, id).size
                Row(
                    Modifier.fillMaxWidth().clickable { onOpenThread(id, mentors, name) }.padding(vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    ChatHistoryAvatar(id, mentors)
                    Spacer(Modifier.width(10.dp))
                    Text(name, color = Paper, fontSize = 13.sp, modifier = Modifier.weight(1f))
                    Text(count.toString() + " сообщений", color = Muted, fontSize = 10.sp)
                }
            }
        }
    }
    if (showCreate) CreateGroupDialog(
        onDismiss = { showCreate = false },
        onCreate = { name, mentors ->
            showCreate = false
            onCreateGroup(name, mentors)
        }
    )
}

private fun chatAvatarUrl(id: String): String = SITE_ASSET + when (id) {
    "barrett" -> "/avatars/barrett.jpg"
    "chico" -> "/avatars/chico.jpg"
    "sean" -> "/avatars/sean.webp"
    "duo" -> "/avatars/duo.jpg"
    "trio" -> "/avatars/trio.jpg"
    else -> "/avatars/barrett.jpg"
}

@Composable
private fun ChatHistoryAvatar(threadId: String, mentors: List<String>) {
    val knownAvatar = when (threadId) {
        "barrett", "chico", "sean", "duo", "trio" -> chatAvatarUrl(threadId)
        else -> null
    }
    val borderColor = when (threadId) {
        "chico" -> Blue
        "sean", "trio" -> Purple
        else -> Orange
    }
    if (knownAvatar != null) {
        AsyncImage(
            model = knownAvatar,
            contentDescription = null,
            modifier = Modifier.size(42.dp).clip(CircleShape).border(1.5.dp, borderColor, CircleShape),
            contentScale = androidx.compose.ui.layout.ContentScale.Crop
        )
    } else {
        val members = mentors.distinct().filter { it in setOf("barrett", "chico", "sean") }.take(3)
        Box(
            Modifier.size(42.dp).clip(CircleShape).border(1.5.dp, Purple, CircleShape)
        ) {
            Row(Modifier.fillMaxSize()) {
                members.forEach { member ->
                    AsyncImage(
                        model = chatAvatarUrl(member),
                        contentDescription = null,
                        modifier = Modifier.weight(1f).fillMaxHeight(),
                        contentScale = androidx.compose.ui.layout.ContentScale.Crop
                    )
                }
            }
        }
    }
}

@Composable
private fun ChatMentorCard(name: String, subtitle: String, image: String, accent: Color, onClick: () -> Unit) {
    Surface(Modifier.fillMaxWidth().clickable { onClick() }, shape = RoundedCornerShape(17.dp), color = MaterialTheme.colorScheme.surface, border = BorderStroke(1.dp, Line)) {
        Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
            AsyncImage(model = image, contentDescription = name, modifier = Modifier.size(58.dp).clip(CircleShape).border(1.5.dp, accent, CircleShape), contentScale = androidx.compose.ui.layout.ContentScale.Crop)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(name, color = accent, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                Text(subtitle, color = Muted, fontSize = 11.sp, lineHeight = 15.sp)
            }
            Icon(Icons.Filled.ChevronRight, null, tint = Muted)
        }
    }
}

@Composable
private fun CreateGroupDialog(onDismiss: () -> Unit, onCreate: (String, List<String>) -> Unit) {
    var name by rememberSaveable { mutableStateOf("Моя группа") }
    var selected by rememberSaveable { mutableStateOf(setOf("barrett", "chico")) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(localizedUiText("Новая группа наставников")) },
        text = {
            Column {
                OutlinedTextField(value = name, onValueChange = { name = it.take(48) }, label = { Text(localizedUiText("Название группы")) }, singleLine = true)
                Spacer(Modifier.height(10.dp))
                listOf("barrett" to "Barrett", "chico" to "Chico", "sean" to "Sean").forEach { (id, label) ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(checked = id in selected, onCheckedChange = { selected = if (it) selected + id else selected - id })
                        Text(label, color = when (id) { "chico" -> Blue; "sean" -> Purple; else -> Orange })
                    }
                }
                Text(localizedUiText("Выбери двух или трёх наставников."), color = Muted, fontSize = 11.sp)
            }
        },
        confirmButton = {
            TextButton(
                onClick = { if (selected.size >= 2 && name.isNotBlank()) onCreate(name.trim(), listOf("barrett", "chico", "sean").filter { it in selected }) },
                enabled = selected.size in 2..3 && name.isNotBlank()
            ) { Text(localizedUiText("Создать")) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(localizedUiText("Отмена")) } }
    )
}

@Composable
internal fun ChatThreadScreen(
    snapshot: AppSnapshot,
    threadId: String,
    title: String,
    mentors: List<String>,
    onBack: () -> Unit,
    onOpenPlan: () -> Unit,
    onSend: (String, ImagePayload?) -> Unit,
    sending: Boolean = false,
    onRetry: (ChatMessage) -> Unit = {},
    onEdit: (ChatMessage, String) -> Unit = { _, _ -> },
    onRegenerate: (ChatMessage) -> Unit = {},
    autonomousConfig: ChatAutonomousConfig = ChatAutonomousConfig(),
    onAutonomousConfigChange: (ChatAutonomousConfig) -> Unit = {},
    onDraftChanged: (String) -> Unit = {},
    autoThinking: Boolean = false
) {
    val context = androidx.compose.ui.platform.LocalContext.current
    var input by rememberSaveable(threadId) { mutableStateOf("") }
    var selectedImage by rememberSaveable(threadId) { mutableStateOf<Uri?>(null) }
    var consent by rememberSaveable(threadId) { mutableStateOf(false) }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        selectedImage = uri
        consent = false
    }
    val messages = remember(snapshot.chatJson, threadId) { AscendStore.readChatMessages(snapshot.chatJson, threadId) }
    var editingMessageId by rememberSaveable(threadId) { mutableStateOf("") }
    var showAutonomousSettings by rememberSaveable(threadId) { mutableStateOf(false) }
    LaunchedEffect(input) { onDraftChanged(input) }
    var editDraft by rememberSaveable(threadId) { mutableStateOf("") }
    val editingMessage = messages.firstOrNull { it.id == editingMessageId && it.role == "user" }

    Column(Modifier.fillMaxSize()) {
        Row(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface).padding(horizontal = 8.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, null, tint = Paper) }
            Column(Modifier.weight(1f)) {
                Text(title, color = Paper, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                Text(mentors.joinToString(" · ") { it.replaceFirstChar(Char::uppercase) }, color = Muted, fontSize = 10.sp)
            }
            if (mentors.size >= 2) {
                TextButton(onClick = { showAutonomousSettings = true }) {
                    Text(
                        when {
                            !autonomousConfig.enabled -> "Авто: выкл."
                            autonomousConfig.frequency == "rare" -> "Авто: редко"
                            autonomousConfig.frequency == "active" -> "Авто: часто"
                            else -> "Авто: обычно"
                        },
                        color = if (autonomousConfig.enabled) Orange else Muted,
                        fontSize = 10.sp
                    )
                }
            }
            TextButton(onClick = onOpenPlan) {
                Icon(Icons.Filled.FitnessCenter, null, tint = Orange, modifier = Modifier.size(15.dp))
                Spacer(Modifier.width(4.dp))
                Text(localizedUiText("План"), color = Orange, fontSize = 11.sp)
            }
        }
        Divider(color = Line)
        LazyColumn(
            Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(9.dp)
        ) {
            if (messages.isEmpty()) {
                item {
                    Panel {
                        Text(localizedUiText("Привет. Я ") + title + ".", color = Orange, fontSize = 19.sp, fontWeight = FontWeight.Bold)
                        Text(localizedUiText("Расскажи о своей цели, и мы разберём её вместе."), color = Paper, fontSize = 13.sp, lineHeight = 19.sp)
                    }
                }
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
                        listOf("Помоги мне составить план", "Разбери мои привычки", "С чего лучше начать?").forEach { prompt ->
                            OutlineAction(prompt, { input = prompt }, Modifier.fillMaxWidth())
                        }
                    }
                }
            }
            items(messages, key = { it.id }) { message ->
                val user = message.role == "user"
                Row(Modifier.fillMaxWidth(), horizontalArrangement = if (user) Arrangement.End else Arrangement.Start) {
                    Column(
                        Modifier.fillMaxWidth(0.88f).clip(RoundedCornerShape(16.dp))
                            .background(if (user) Color(0xFF2A1A12) else MaterialTheme.colorScheme.surface)
                            .padding(13.dp)
                    ) {
                        if (!user) {
                            Text(message.sender.replaceFirstChar(Char::uppercase), color = when (message.sender) {
                                "chico" -> Blue
                                "sean" -> Purple
                                else -> Orange
                            }, fontSize = 9.sp, fontWeight = FontWeight.Bold)
                            Spacer(Modifier.height(4.dp))
                        }
                        Text(message.text.ifBlank { "Фото прикреплено" }, color = Paper, fontSize = 13.sp, lineHeight = 19.sp)
                        if (message.status == "error") {
                            Text(message.error ?: "Не удалось отправить. Проверь подключение и повтори.", color = Color(0xFFF87171), fontSize = 10.sp)
                        }
                        if (user || message.followUps.isNotEmpty() || message.role == "assistant") {
                            Row(
                                Modifier.fillMaxWidth(),
                                horizontalArrangement = if (user) Arrangement.End else Arrangement.Start
                            ) {
                                if (user) {
                                    TextButton(
                                        onClick = {
                                            editingMessageId = message.id
                                            editDraft = message.text
                                        },
                                        enabled = !sending && message.status != "sending"
                                    ) { Text(localizedUiText("Изменить"), fontSize = 10.sp, color = Muted) }
                                    if (message.status == "error") {
                                        TextButton(onClick = { onRetry(message) }, enabled = !sending) {
                                            val failed = message.failedTargets
                                            Text(
                                                if (failed.isEmpty()) "Повторить" else "Повторить: " + failed.joinToString(", ") { it.replaceFirstChar(Char::uppercase) },
                                                fontSize = 10.sp, color = Orange
                                            )
                                        }
                                    }
                                } else {
                                    if (message.status == "sent") {
                                        TextButton(onClick = { onRegenerate(message) }, enabled = !sending) {
                                            Text(localizedUiText("Перегенерировать"), fontSize = 10.sp, color = Muted)
                                        }
                                    }
                                }
                            }
                            if (!user && message.followUps.isNotEmpty()) {
                                Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                                    message.followUps.take(3).forEach { followUp ->
                                        AssistChip(
                                            onClick = { input = followUp },
                                            label = { Text(followUp, fontSize = 10.sp) },
                                            enabled = !sending
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
            if (sending || autoThinking) item {
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(8.dp)) {
                    CircularProgressIndicator(modifier = Modifier.size(17.dp), color = Orange, strokeWidth = 2.dp)
                    Spacer(Modifier.width(9.dp))
                    Text(
                        if (sending) "Наставники готовят ответ…" else "Один из наставников продолжает разговор…",
                        color = Muted, fontSize = 11.sp
                    )
                }
            }
        }
        if (selectedImage != null) {
            Row(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface).padding(horizontal = 14.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Filled.Image, null, tint = Orange)
                Text(localizedUiText("Фотография выбрана"), color = Paper, fontSize = 11.sp, modifier = Modifier.weight(1f).padding(start = 8.dp))
                IconButton(onClick = { selectedImage = null; consent = false }) { Icon(Icons.Filled.Close, null, tint = Muted) }
            }
            Row(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface).padding(horizontal = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                Checkbox(checked = consent, onCheckedChange = { consent = it })
                Text(localizedUiText("Согласен отправить фото AI-провайдеру для анализа"), color = Muted, fontSize = 10.sp, lineHeight = 14.sp)
            }
        }
        Row(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface).padding(9.dp), verticalAlignment = Alignment.Bottom) {
            IconButton(onClick = { picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }, enabled = !sending) {
                Icon(Icons.Filled.CameraAlt, null, tint = Muted)
            }
            OutlinedTextField(
                value = input, onValueChange = { input = it.take(1500); onDraftChanged(input) },
                modifier = Modifier.weight(1f), placeholder = { Text(localizedUiText("Сообщение…")) },
                maxLines = 4, shape = RoundedCornerShape(16.dp)
            )
            IconButton(
                onClick = {
                    val uri = selectedImage
                    if (uri != null && !consent) return@IconButton
                    val payload = if (uri != null) encodeChatImage(context, uri) else null
                    onSend(input, payload)
                    input = ""
                    onDraftChanged("")
                    selectedImage = null
                    consent = false
                },
                enabled = !sending && (input.isNotBlank() || selectedImage != null)
            ) { Icon(Icons.AutoMirrored.Filled.Send, null, tint = Orange) }
        }
    }
    if (showAutonomousSettings && mentors.size >= 2) {
        AlertDialog(
            onDismissRequest = { showAutonomousSettings = false },
            title = { Text(localizedUiText("Автономная инициатива")) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        "После твоего сообщения наставник может самостоятельно продолжить обсуждение, пока этот чат открыт.",
                        color = Muted, fontSize = 12.sp
                    )
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(localizedUiText("Разрешить инициативу"), color = Paper, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                            Text(localizedUiText("Можно отключить в любой момент"), color = Muted, fontSize = 10.sp)
                        }
                        Switch(
                            checked = autonomousConfig.allowInitiative && autonomousConfig.frequency != "off",
                            onCheckedChange = { enabled ->
                                onAutonomousConfigChange(autonomousConfig.copy(
                                    allowInitiative = enabled,
                                    frequency = if (enabled && autonomousConfig.frequency == "off") "normal" else autonomousConfig.frequency
                                ))
                            }
                        )
                    }
                    Text(localizedUiText("Частота"), color = Paper, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    listOf("rare" to "Редко", "normal" to "Обычно", "active" to "Часто").forEach { (value, label) ->
                        Row(
                            Modifier.fillMaxWidth().clickable {
                                onAutonomousConfigChange(autonomousConfig.copy(frequency = value, allowInitiative = true))
                            }.padding(vertical = 3.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            RadioButton(
                                selected = autonomousConfig.frequency == value && autonomousConfig.allowInitiative,
                                onClick = { onAutonomousConfigChange(autonomousConfig.copy(frequency = value, allowInitiative = true)) }
                            )
                            Text(label, color = Paper, fontSize = 12.sp)
                        }
                    }
                    Text(localizedUiText("В фоне, при наборе текста и после лимита ответов инициатива не запускается."), color = Muted, fontSize = 10.sp)
                }
            },
            confirmButton = { TextButton(onClick = { showAutonomousSettings = false }) { Text(localizedUiText("Готово"), color = Orange) } }
        )
    }
    if (editingMessage != null) {
        AlertDialog(
            onDismissRequest = { editingMessageId = "" },
            title = { Text(localizedUiText("Изменить сообщение")) },
            text = {
                OutlinedTextField(
                    value = editDraft,
                    onValueChange = { editDraft = it.take(1500) },
                    modifier = Modifier.fillMaxWidth(),
                    minLines = 2,
                    maxLines = 6
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        onEdit(editingMessage, editDraft)
                        editingMessageId = ""
                    },
                    enabled = editDraft.trim().isNotEmpty() && !sending
                ) { Text(localizedUiText("Изменить и отправить"), color = Orange) }
            },
            dismissButton = {
                TextButton(onClick = { editingMessageId = "" }) { Text(localizedUiText("Отмена")) }
            }
        )
    }
}

private fun encodeChatImage(context: Context, uri: Uri): ImagePayload? {
    return try {
        val bitmap = context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it) } ?: return null
        val scale = minOf(1f, 1600f / maxOf(bitmap.width, bitmap.height))
        val resized = if (scale < 1f) Bitmap.createScaledBitmap(bitmap, (bitmap.width * scale).toInt(), (bitmap.height * scale).toInt(), true) else bitmap
        val output = ByteArrayOutputStream()
        resized.compress(Bitmap.CompressFormat.JPEG, 84, output)
        if (resized !== bitmap) resized.recycle()
        if (!bitmap.isRecycled) bitmap.recycle()
        val bytes = output.toByteArray()
        if (bytes.size > 5 * 1024 * 1024) return null
        ImagePayload("image/jpeg", Base64.encodeToString(bytes, Base64.NO_WRAP), bytes.size)
    } catch (_: Exception) {
        null
    }
}
