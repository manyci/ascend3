package com.manyci.ascend

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ProgressionDisplayTest {
    @Test
    fun looksmaxxingTierBoundariesMatchR10() {
        val cases = listOf(
            0 to Pair(1, "SUB 3"),
            100 to Pair(2, "SUB 3"),
            225 to Pair(3, "SUB 3"),
            1050 to Pair(7, "SUB 3"),
            1300 to Pair(8, "SUB 5"),
            2600 to Pair(12, "SUB 5"),
            2975 to Pair(13, "LTN"),
            4675 to Pair(17, "LTN"),
            5125 to Pair(18, "MTN"),
            7350 to Pair(22, "MTN"),
            7975 to Pair(23, "HTN"),
            10725 to Pair(27, "HTN"),
            11475 to Pair(28, "CHADLITE"),
            14725 to Pair(32, "CHADLITE"),
            15600 to Pair(33, "CHAD"),
            17425 to Pair(35, "CHAD")
        )

        cases.forEach { (xp, expected) ->
            val display = progressionDisplay(xp, "looksmaxxing")
            assertEquals("level at $xp XP", expected.first, display.level)
            assertEquals("tier at $xp XP", expected.second, display.primaryLabel)
            assertTrue("progress percent at $xp XP", display.percent in 0..100)
        }
    }

    @Test
    fun standardModeKeepsTheUnderlyingLevelAndXpProgress() {
        val display = progressionDisplay(1300, "standard")
        assertEquals(8, display.level)
        assertEquals("УРОВЕНЬ 8", display.primaryLabel)
        assertEquals(75, display.into)
        assertEquals(275, display.need)
        assertEquals("уровня 9", display.nextLabel)
        assertTrue(display.percent in 0..100)
    }

    @Test
    fun changingDisplayModeDoesNotChangeXpLevel() {
        val xp = 11475
        val standard = progressionDisplay(xp, "standard")
        val looksmaxxing = progressionDisplay(xp, "looksmaxxing")
        assertEquals(standard.level, looksmaxxing.level)
        assertEquals("УРОВЕНЬ 28", standard.primaryLabel)
        assertEquals("CHADLITE", looksmaxxing.primaryLabel)
    }
}
