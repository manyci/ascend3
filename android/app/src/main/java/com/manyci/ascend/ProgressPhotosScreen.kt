package com.manyci.ascend

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.abs

@Composable
internal fun ProgressPhotosScreen(
    snapshot: AppSnapshot,
    saving: Boolean,
    saveError: String?,
    onBack: () -> Unit,
    onAddPhoto: (Uri, String, String) -> Unit,
    onDeletePhoto: (ProgressPhoto) -> Unit
) {
    val context = LocalContext.current
    var addOpen by rememberSaveable { mutableStateOf(false) }
    var waitingForSave by rememberSaveable { mutableStateOf(false) }
    var photoCountWhenSaving by rememberSaveable { mutableIntStateOf(snapshot.photos.size) }
    LaunchedEffect(snapshot.photos.size, waitingForSave) {
        if (waitingForSave && snapshot.photos.size > photoCountWhenSaving) {
            waitingForSave = false
            addOpen = false
        }
    }
    var detailPhoto by remember { mutableStateOf<ProgressPhoto?>(null) }
    var confirmDelete by remember { mutableStateOf<ProgressPhoto?>(null) }
    var beforeId by rememberSaveable { mutableStateOf("") }
    var afterId by rememberSaveable { mutableStateOf("") }
    var revealed by remember { mutableStateOf(emptySet<String>()) }

    val photos = snapshot.photos.sortedByDescending { it.timestamp }
    LaunchedEffect(photos) {
        if (photos.isNotEmpty()) {
            if (photos.none { it.id == beforeId }) beforeId = photos.last().id
            if (photos.none { it.id == afterId }) afterId = photos.first().id
        } else {
            beforeId = ""
            afterId = ""
        }
    }
    val before = photos.firstOrNull { it.id == beforeId }
    val after = photos.firstOrNull { it.id == afterId }

    if (addOpen) {
        AddProgressPhotoDialog(
            saving = saving,
            saveError = saveError,
            onDismiss = { if (!saving) { addOpen = false; waitingForSave = false } },
            onSave = { uri, label, note ->
                photoCountWhenSaving = snapshot.photos.size
                waitingForSave = true
                onAddPhoto(uri, label, note)
            }
        )
    }
    if (detailPhoto != null) {
        val photo = detailPhoto!!
        AlertDialog(
            onDismissRequest = { detailPhoto = null },
            title = { Text(localizedUiText(photoLabel(photo.label))) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(9.dp)) {
                    AsyncImage(
                        model = ProgressPhotoFiles.file(context, photo.fullName),
                        contentDescription = localizedUiText("Фото прогресса"),
                        modifier = Modifier.fillMaxWidth().heightIn(max = 420.dp).clip(RoundedCornerShape(14.dp)),
                        contentScale = ContentScale.Fit
                    )
                    Text(formatPhotoDate(photo.timestamp), color = Muted, fontSize = 11.sp)
                    if (photo.note.isNotBlank()) Text(photo.note, color = Paper, fontSize = 13.sp)
                }
            },
            confirmButton = {
                TextButton(onClick = { confirmDelete = photo; detailPhoto = null }) {
                    Icon(Icons.Filled.Delete, null, tint = Color(0xFFF87171))
                    Spacer(Modifier.width(5.dp))
                    Text(localizedUiText("Удалить"), color = Color(0xFFF87171))
                }
            },
            dismissButton = { TextButton(onClick = { detailPhoto = null }) { Text(localizedUiText("Закрыть")) } }
        )
    }
    if (confirmDelete != null) {
        val photo = confirmDelete!!
        AlertDialog(
            onDismissRequest = { confirmDelete = null },
            title = { Text(localizedUiText("Удалить фотографию?")) },
            text = { Text(localizedUiText("Оригинал и миниатюра будут удалены с этого устройства.")) },
            confirmButton = {
                TextButton(onClick = {
                    confirmDelete = null
                    onDeletePhoto(photo)
                }) { Text(localizedUiText("Удалить"), color = Color(0xFFF87171)) }
            },
            dismissButton = { TextButton(onClick = { confirmDelete = null }) { Text(localizedUiText("Отмена")) } }
        )
    }

    LazyColumn(
        Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Назад", tint = Paper) }
                Column(Modifier.weight(1f)) {
                    Text(localizedUiText("ПРОГРЕСС"), color = Orange, fontSize = 9.sp, fontWeight = FontWeight.Bold)
                    Text(localizedUiText("Фото прогресса"), color = Paper, fontSize = 24.sp, fontWeight = FontWeight.Bold)
                }
                Text(photos.size.toString(), color = Muted, fontSize = 12.sp)
            }
        }
        item {
            Panel {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    SectionLabel(localizedUiText("ДО / ПОСЛЕ"))
                    Spacer(Modifier.weight(1f))
                    Text(localizedUiText("Локально"), color = Muted, fontSize = 10.sp)
                }
                if (photos.size < 2) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        ComparePlaceholder("ДО", Modifier.weight(1f))
                        ComparePlaceholder("ПОСЛЕ", Modifier.weight(1f))
                    }
                    Text(
                        localizedUiText(
                            if (photos.isEmpty()) "Добавь фотографию, а затем ещё одну, чтобы сравнить изменения."
                            else "Добавь ещё одну фотографию для сравнения."
                        ),
                        color = Muted,
                        fontSize = 11.sp,
                        lineHeight = 16.sp
                    )
                } else {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        ComparePhotoCard(
                            caption = "ДО",
                            photo = before,
                            blurred = snapshot.blurPhotos && before != null && before.id !in revealed,
                            onClick = { before?.let { revealed = revealed + it.id } },
                            modifier = Modifier.weight(1f)
                        )
                        ComparePhotoCard(
                            caption = "ПОСЛЕ",
                            photo = after,
                            blurred = snapshot.blurPhotos && after != null && after.id !in revealed,
                            onClick = { after?.let { revealed = revealed + it.id } },
                            modifier = Modifier.weight(1f)
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        PhotoChoiceButton(
                            label = "Выбрать «до»",
                            photos = photos,
                            selectedId = beforeId,
                            onSelected = { beforeId = it },
                            modifier = Modifier.weight(1f)
                        )
                        PhotoChoiceButton(
                            label = "Выбрать «после»",
                            photos = photos,
                            selectedId = afterId,
                            onSelected = { afterId = it },
                            modifier = Modifier.weight(1f)
                        )
                    }
                    if (before != null && after != null) {
                        val gap = abs(daysBetween(before.timestamp, after.timestamp))
                        Text(localizedUiText("Между фотографиями: $gap дн."), color = Muted, fontSize = 10.sp)
                    }
                }
            }
        }
        item {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    SectionLabel(localizedUiText("ТВОИ ФОТОГРАФИИ"))
                    Text(localizedUiText("Только на этом устройстве"), color = Muted, fontSize = 10.sp)
                }
                TextButton(onClick = { photoCountWhenSaving = snapshot.photos.size; addOpen = true }, enabled = !saving) {
                    Icon(Icons.Filled.Add, null, tint = Orange)
                    Text(localizedUiText("Добавить"), color = Orange)
                }
            }
        }
        if (photos.isEmpty()) {
            item {
                Panel {
                    Text(localizedUiText("Фотоархив пока пуст"), color = Paper, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                    Text(localizedUiText("Добавь снимки с меткой «До», «Прогресс» или «После». Они останутся в памяти приложения."), color = Muted, fontSize = 12.sp, lineHeight = 17.sp)
                    AccentButton(localizedUiText("Добавить фото"), { photoCountWhenSaving = snapshot.photos.size; addOpen = true }, Modifier.fillMaxWidth(), !saving)
                }
            }
        } else {
            items(photos.take(11), key = { it.id }) { photo ->
                Row(
                    Modifier.fillMaxWidth().clickable { detailPhoto = photo },
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    AsyncImage(
                        model = ProgressPhotoFiles.file(context, photo.thumbName),
                        contentDescription = localizedUiText(photoLabel(photo.label)),
                        modifier = Modifier.size(82.dp).clip(RoundedCornerShape(13.dp))
                            .then(if (snapshot.blurPhotos && photo.id !in revealed) Modifier.blur(13.dp) else Modifier),
                        contentScale = ContentScale.Crop
                    )
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Text(localizedUiText(photoLabel(photo.label)), color = Orange, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                        Text(formatPhotoDate(photo.timestamp), color = Paper, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        if (photo.note.isNotBlank()) Text(photo.note, color = Muted, fontSize = 10.sp, maxLines = 2)
                    }
                    TextButton(onClick = { revealed = revealed + photo.id; detailPhoto = photo }) {
                        Text(localizedUiText("Открыть"), color = Orange, fontSize = 10.sp)
                    }
                }
                Divider(color = Line)
            }
            if (photos.size > 11) item {
                Text(localizedUiText("Показаны 11 последних фотографий из ") + photos.size, color = Muted, fontSize = 10.sp)
            }
        }
        item {
            Text(localizedUiText("Фото хранятся локально. Они не отправляются AI-провайдерам при добавлении в архив."), color = Muted, fontSize = 10.sp, lineHeight = 15.sp)
        }
    }
}

@Composable
private fun ComparePlaceholder(label: String, modifier: Modifier = Modifier) {
    Box(
        modifier.height(150.dp).clip(RoundedCornerShape(13.dp)).background(SurfaceTwo),
        contentAlignment = Alignment.Center
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(label, color = Orange, fontSize = 10.sp, fontWeight = FontWeight.Bold)
            Text(localizedUiText("Нет фото"), color = Muted, fontSize = 11.sp)
        }
    }
}

@Composable
private fun ComparePhotoCard(
    caption: String,
    photo: ProgressPhoto?,
    blurred: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    Column(modifier) {
        Text(localizedUiText(caption), color = Orange, fontSize = 9.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(5.dp))
        if (photo == null) {
            ComparePlaceholder(caption, Modifier.fillMaxWidth())
        } else {
            AsyncImage(
                model = File(LocalContext.current.filesDir, "progress_photos/" + photo.thumbName),
                contentDescription = caption,
                modifier = Modifier.fillMaxWidth().height(150.dp).clip(RoundedCornerShape(13.dp))
                    .then(if (blurred) Modifier.blur(13.dp) else Modifier)
                    .clickable { onClick() },
                contentScale = ContentScale.Crop
            )
            Text(formatPhotoDate(photo.timestamp), color = Muted, fontSize = 9.sp)
        }
    }
}

@Composable
private fun PhotoChoiceButton(
    label: String,
    photos: List<ProgressPhoto>,
    selectedId: String,
    onSelected: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    var expanded by remember { mutableStateOf(false) }
    Box(modifier) {
        OutlinedButton(onClick = { expanded = true }, modifier = Modifier.fillMaxWidth(), contentPadding = PaddingValues(horizontal = 8.dp, vertical = 7.dp)) {
            Text(localizedUiText(label), fontSize = 9.sp, maxLines = 1)
        }
        DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
            photos.forEach { photo ->
                DropdownMenuItem(
                    text = { Text(localizedUiText(photoLabel(photo.label)) + " · " + formatPhotoDate(photo.timestamp), fontSize = 10.sp) },
                    onClick = { onSelected(photo.id); expanded = false },
                    trailingIcon = { if (photo.id == selectedId) Text("✓", color = Orange) }
                )
            }
        }
    }
}

@Composable
private fun AddProgressPhotoDialog(
    saving: Boolean,
    saveError: String?,
    onDismiss: () -> Unit,
    onSave: (Uri, String, String) -> Unit
) {
    var uri by rememberSaveable { mutableStateOf<Uri?>(null) }
    var label by rememberSaveable { mutableStateOf("PROGRESS") }
    var note by rememberSaveable { mutableStateOf("") }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri = it }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(localizedUiText("Добавить фото прогресса")) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(9.dp)) {
                if (uri != null) {
                    AsyncImage(
                        model = uri,
                        contentDescription = localizedUiText("Предпросмотр"),
                        modifier = Modifier.fillMaxWidth().height(150.dp).clip(RoundedCornerShape(12.dp)),
                        contentScale = ContentScale.Crop
                    )
                }
                OutlinedButton(
                    onClick = { picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(Icons.Filled.Add, null)
                    Spacer(Modifier.width(6.dp))
                    Text(localizedUiText(if (uri == null) "Выбрать фотографию" else "Выбрать другую"))
                }
                Text(localizedUiText("МЕТКА"), color = Muted, fontSize = 9.sp, fontWeight = FontWeight.Bold)
                Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                    listOf("BEFORE" to "До", "PROGRESS" to "Прогресс", "AFTER" to "После").forEach { (id, name) ->
                        FilterChip(
                            selected = label == id,
                            onClick = { label = id },
                            label = { Text(localizedUiText(name), fontSize = 10.sp) }
                        )
                    }
                }
                OutlinedTextField(
                    value = note,
                    onValueChange = { note = it.take(80) },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text(localizedUiText("Заметка")) },
                    singleLine = true,
                    supportingText = { Text(note.length.toString() + " / 80") }
                )
                Text(localizedUiText("Фото сохраняется на устройстве и не отправляется AI."), color = Muted, fontSize = 10.sp, lineHeight = 14.sp)
                if (!saveError.isNullOrBlank()) {
                    Text(saveError, color = Color(0xFFF87171), fontSize = 10.sp, lineHeight = 14.sp)
                }
            }
        },
        confirmButton = {
            TextButton(
                onClick = { uri?.let { onSave(it, label, note.trim()) } },
                enabled = uri != null && !saving
            ) {
                if (saving) CircularProgressIndicator(Modifier.size(15.dp), strokeWidth = 2.dp)
                else Text(localizedUiText("Сохранить"), color = Orange)
            }
        },
        dismissButton = { TextButton(onClick = onDismiss, enabled = !saving) { Text(localizedUiText("Отмена")) } }
    )
}

private fun photoLabel(label: String): String = when (label) {
    "BEFORE" -> "До"
    "AFTER" -> "После"
    else -> "Прогресс"
}

@Composable
private fun formatPhotoDate(timestamp: Long): String {
    val locale = if (LocalAscendLanguage.current == "en") Locale.ENGLISH else Locale("ru")
    return SimpleDateFormat("dd MMM yyyy", locale).format(Date(timestamp))
}

private fun daysBetween(first: Long, second: Long): Long =
    (second / 86_400_000L) - (first / 86_400_000L)
