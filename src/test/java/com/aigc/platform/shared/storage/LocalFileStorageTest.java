package com.aigc.platform.shared.storage;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.*;

class LocalFileStorageTest {

    private LocalFileStorage storage;

    @TempDir
    Path tempDir;

    @BeforeEach
    void setUp() {
        storage = new LocalFileStorage(tempDir.toString());
    }

    @Test
    void putAndGet_shouldRoundTrip() throws Exception {
        String content = "hello world";
        InputStream input = new ByteArrayInputStream(content.getBytes());

        String fileRef = storage.put(input, "text/plain", "project", "123");
        assertNotNull(fileRef);
        assertTrue(fileRef.startsWith("project/123/"));
        assertTrue(fileRef.endsWith(".txt"));

        InputStream retrieved = storage.get(fileRef);
        assertArrayEquals(content.getBytes(), retrieved.readAllBytes());
    }

    @Test
    void exists_shouldReturnTrueAfterPut() {
        InputStream input = new ByteArrayInputStream("data".getBytes());
        String fileRef = storage.put(input, "application/json", "library", "lib");

        assertTrue(storage.exists(fileRef));
        assertFalse(storage.exists("nonexistent/file.bin"));
    }

    @Test
    void delete_shouldRemoveFile() {
        InputStream input = new ByteArrayInputStream("data".getBytes());
        String fileRef = storage.put(input, "image/png", "project", "456");

        assertTrue(storage.exists(fileRef));
        storage.delete(fileRef);
        assertFalse(storage.exists(fileRef));
    }

    @Test
    void previewUrl_shouldReturnApiPath() {
        String url = storage.previewUrl("project/123/asset/abc.png");
        assertEquals("/api/files/project/123/asset/abc.png", url);
    }

    @Test
    void put_differentScopes_shouldStoreInSeparateDirs() {
        InputStream input1 = new ByteArrayInputStream("a".getBytes());
        InputStream input2 = new ByteArrayInputStream("b".getBytes());

        String ref1 = storage.put(input1, "image/png", "project", "111");
        String ref2 = storage.put(input2, "image/png", "library", "222");

        assertTrue(ref1.startsWith("project/111/"));
        assertTrue(ref2.startsWith("library/222/"));
    }
}
