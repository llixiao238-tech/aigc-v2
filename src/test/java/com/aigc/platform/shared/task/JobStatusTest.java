package com.aigc.platform.shared.task;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class JobStatusTest {

    @Test
    void isTerminal_shouldReturnTrueForSucceeded() {
        assertTrue(JobStatus.SUCCEEDED.isTerminal());
    }

    @Test
    void isTerminal_shouldReturnTrueForFailed() {
        assertTrue(JobStatus.FAILED.isTerminal());
    }

    @Test
    void isTerminal_shouldReturnTrueForCancelled() {
        assertTrue(JobStatus.CANCELLED.isTerminal());
    }

    @Test
    void isTerminal_shouldReturnFalseForPending() {
        assertFalse(JobStatus.PENDING.isTerminal());
    }

    @Test
    void isTerminal_shouldReturnFalseForRunning() {
        assertFalse(JobStatus.RUNNING.isTerminal());
    }
}
