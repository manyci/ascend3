package com.manyci.ascend

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

@Composable
internal fun AchievementsScreen(snapshot: AppSnapshot, onBack: () -> Unit) {
    val unlockedCount = snapshot.achievements.size
    val sorted = R10_ACHIEVEMENTS.sortedByDescending { it.id in snapshot.achievements }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        item {
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Назад", tint = Paper) }
                Column(Modifier.weight(1f)) {
                    Text(localizedUiText("Достижения"), color = Paper, fontSize = 22.sp, fontWeight = FontWeight.Bold)
                    Text(localizedUiText("Награды ASCEND R10"), color = Muted, fontSize = 11.sp)
                }
            }
        }
        item {
            Panel {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        SectionLabel(localizedUiText("РАЗБЛОКИРОВАНО"))
                        Text("$unlockedCount / ${R10_ACHIEVEMENTS.size}", color = Paper, fontSize = 30.sp, fontWeight = FontWeight.Bold)
                    }
                    Text("🏆", fontSize = 38.sp)
                }
                Spacer(Modifier.height(10.dp))
                Box(Modifier.fillMaxWidth().height(8.dp).clip(CircleShape).background(Line)) {
                    Box(Modifier.fillMaxWidth(unlockedCount.toFloat() / R10_ACHIEVEMENTS.size.toFloat()).height(8.dp).clip(CircleShape).background(Orange))
                }
            }
        }
        items(sorted, key = { it.id }) { achievement ->
            val current = achievementCurrent(snapshot, achievement)
            val unlocked = achievement.id in snapshot.achievements
            val progress = (current.toFloat() / achievement.goal.toFloat()).coerceIn(0f, 1f)
            Panel {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(48.dp).clip(CircleShape).background(if (unlocked) Color(0xFF3A2718) else SurfaceTwo), contentAlignment = Alignment.Center) {
                        Text(if (unlocked) achievement.icon else "🔒", fontSize = 22.sp)
                    }
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Text(achievement.name, color = if (unlocked) Orange else Paper, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                        Text(achievement.description, color = Muted, fontSize = 11.sp, lineHeight = 15.sp)
                    }
                    if (unlocked) Text("✓", color = Green, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                }
                if (!unlocked) {
                    Spacer(Modifier.height(10.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.weight(1f).height(5.dp).clip(CircleShape).background(Line)) {
                            Box(Modifier.fillMaxWidth(progress).height(5.dp).clip(CircleShape).background(Orange))
                        }
                        Spacer(Modifier.width(9.dp))
                        Text("${current.coerceAtMost(achievement.goal)} / ${achievement.goal}", color = Muted, fontSize = 10.sp)
                    }
                } else Text(localizedUiText("РАЗБЛОКИРОВАНО"), color = Green, fontSize = 9.sp, fontWeight = FontWeight.Bold)
            }
        }
    }
}

private fun achievementCurrent(snapshot: AppSnapshot, achievement: R10Achievement): Int =
    when (achievement.key) {
        "xp" -> snapshot.xp
        "level" -> {
            fun total(level: Int): Double { val n = level - 1; return 100.0 * n + 12.5 * n * (n - 1) }
            var level = 1
            while (level < 500 && total(level + 1) <= snapshot.xp.toDouble()) level++
            level
        }
        "streakBest" -> snapshot.bestStreak
        "tasks" -> snapshot.statsTasks
        "guides" -> snapshot.statsGuides
        "perfect" -> snapshot.statsPerfect
        "photos" -> snapshot.statsPhotos
        "favorites" -> snapshot.favorites.size
        "cats" -> snapshot.studiedCategories.size
        else -> 0
    }
