package com.aigc.platform.shared.task;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class GenerationJobTest {

    private GenerationJob job;

    @BeforeEach
    void setUp() {
        job = GenerationJob.builder()
                .type(JobType.PARSE_PROJECT)
                .status(JobStatus.PENDING)
                .build();
    }

    @Test
    void markRunning_shouldSetStatusAndStartedAt() {
        job.markRunning();
        assertEquals(JobStatus.RUNNING, job.getStatus());
        assertNotNull(job.getStartedAt());
    }

    @Test
    void markSucceeded_shouldSetResultAndTokenCost() {
        job.markRunning();
        job.markSucceeded("{\"result\":\"ok\"}", 150);
        assertEquals(JobStatus.SUCCEEDED, job.getStatus());
        assertEquals("{\"result\":\"ok\"}", job.getResult());
        assertEquals(150, job.getTokenCost());
        assertNotNull(job.getFinishedAt());
    }

    @Test
    void markFailed_shouldSetError() {
        job.markRunning();
        job.markFailed("connection timeout");
        assertEquals(JobStatus.FAILED, job.getStatus());
        assertEquals("connection timeout", job.getError());
        assertNotNull(job.getFinishedAt());
    }

    @Test
    void incrementRetry_shouldTrackCountAndAllowUpTo2() {
        assertTrue(job.canRetry());
        assertTrue(job.incrementRetry());
        assertEquals(1, job.getRetryCount());

        assertTrue(job.canRetry());
        assertTrue(job.incrementRetry());
        assertEquals(2, job.getRetryCount());

        assertFalse(job.canRetry());
    }

    @Test
    void resetForRetry_shouldClearStatusAndTimestamps() {
        job.markRunning();
        job.markFailed("error");

        job.resetForRetry();
        assertEquals(JobStatus.PENDING, job.getStatus());
        assertNull(job.getStartedAt());
        assertNull(job.getFinishedAt());
        assertNull(job.getError());
    }

    @Test
    void markCancelled_shouldSetCancelledStatus() {
        job.markCancelled();
        assertEquals(JobStatus.CANCELLED, job.getStatus());
        assertNotNull(job.getFinishedAt());
    }
}
