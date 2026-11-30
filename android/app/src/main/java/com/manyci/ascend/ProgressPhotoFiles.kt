package com.manyci.ascend

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileOutputStream

internal object ProgressPhotoFiles {
    private const val FOLDER = "progress_photos"

    private fun folder(context: Context): File =
        File(context.filesDir, FOLDER).apply { if (!exists()) mkdirs() }

    suspend fun save(context: Context, uri: Uri, id: String): Pair<String, String> =
        withContext(Dispatchers.IO) {
            val source = context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it) }
                ?: throw IllegalArgumentException("Не удалось прочитать выбранное изображение.")
            try {
                val fullBitmap = scaleTo(source, 1280)
                val thumbBitmap = scaleTo(fullBitmap, 480)
                val directory = folder(context)
                val fullName = id + "-full.jpg"
                val thumbName = id + "-thumb.jpg"
                val fullFile = File(directory, fullName)
                val thumbFile = File(directory, thumbName)
                try {
                    FileOutputStream(fullFile).use { out ->
                        if (!fullBitmap.compress(Bitmap.CompressFormat.JPEG, 85, out)) {
                            throw IllegalStateException("Не удалось подготовить оригинал фотографии.")
                        }
                    }
                    FileOutputStream(thumbFile).use { out ->
                        if (!thumbBitmap.compress(Bitmap.CompressFormat.JPEG, 78, out)) {
                            throw IllegalStateException("Не удалось подготовить миниатюру фотографии.")
                        }
                    }
                } catch (e: Exception) {
                    fullFile.delete()
                    thumbFile.delete()
                    throw e
                } finally {
                    if (thumbBitmap !== fullBitmap) thumbBitmap.recycle()
                    if (fullBitmap !== source) fullBitmap.recycle()
                }
                fullName to thumbName
            } finally {
                if (!source.isRecycled) source.recycle()
            }
        }

    private fun scaleTo(source: Bitmap, maxSide: Int): Bitmap {
        val max = maxOf(source.width, source.height)
        if (max <= maxSide) return source
        val ratio = maxSide.toFloat() / max.toFloat()
        return Bitmap.createScaledBitmap(
            source,
            (source.width * ratio).toInt().coerceAtLeast(1),
            (source.height * ratio).toInt().coerceAtLeast(1),
            true
        )
    }

    fun file(context: Context, name: String): File = File(folder(context), name)

    fun delete(context: Context, photo: ProgressPhoto) {
        file(context, photo.fullName).delete()
        file(context, photo.thumbName).delete()
    }

    fun clear(context: Context) {
        folder(context).listFiles()?.forEach { it.delete() }
    }
}
