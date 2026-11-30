package com.manyci.ascend

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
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
            val source = decodeSampled(context, uri, 1280)
                ?: throw IllegalArgumentException("Не удалось прочитать выбранное изображение.")
            val oriented = applyExifOrientation(context, uri, source)
            try {
                val fullBitmap = scaleTo(oriented, 1280)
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
                    if (fullBitmap !== oriented) fullBitmap.recycle()
                }
                fullName to thumbName
            } finally {
                if (!oriented.isRecycled) oriented.recycle()
                if (source !== oriented && !source.isRecycled) source.recycle()
            }
        }

    private fun decodeSampled(context: Context, uri: Uri, maxSide: Int): Bitmap? {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
        var sample = 1
        while (maxOf(bounds.outWidth / sample, bounds.outHeight / sample) > maxSide * 2) sample *= 2
        val options = BitmapFactory.Options().apply { inSampleSize = sample; inPreferredConfig = Bitmap.Config.ARGB_8888 }
        return context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, options) }
    }

    private fun applyExifOrientation(context: Context, uri: Uri, bitmap: Bitmap): Bitmap {
        return try {
            val orientation = context.contentResolver.openInputStream(uri)?.use { input ->
                ExifInterface(input).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
            } ?: ExifInterface.ORIENTATION_NORMAL
            val degrees = when (orientation) {
                ExifInterface.ORIENTATION_ROTATE_90 -> 90f
                ExifInterface.ORIENTATION_ROTATE_180 -> 180f
                ExifInterface.ORIENTATION_ROTATE_270 -> 270f
                ExifInterface.ORIENTATION_TRANSPOSE -> 90f
                ExifInterface.ORIENTATION_TRANSVERSE -> 270f
                else -> 0f
            }
            val flip = orientation == ExifInterface.ORIENTATION_FLIP_HORIZONTAL ||
                orientation == ExifInterface.ORIENTATION_FLIP_VERTICAL ||
                orientation == ExifInterface.ORIENTATION_TRANSPOSE ||
                orientation == ExifInterface.ORIENTATION_TRANSVERSE
            if (degrees == 0f && !flip) return bitmap
            val matrix = Matrix().apply {
                if (flip) postScale(-1f, 1f)
                if (degrees != 0f) postRotate(degrees)
            }
            Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, matrix, true).also {
                if (it !== bitmap) bitmap.recycle()
            }
        } catch (_: Exception) { bitmap }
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
        delete(context, photo.fullName, photo.thumbName)
    }

    fun delete(context: Context, fullName: String, thumbName: String) {
        file(context, fullName).delete()
        file(context, thumbName).delete()
    }

    fun clear(context: Context) {
        folder(context).listFiles()?.forEach { it.delete() }
    }
}
