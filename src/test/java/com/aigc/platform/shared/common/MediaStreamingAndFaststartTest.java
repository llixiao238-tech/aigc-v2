package com.aigc.platform.shared.common;

import com.aigc.platform.shared.storage.LocalFileStorage;
import com.aigc.platform.shared.storage.Mp4FaststartRemuxer;
import com.aigc.platform.workshop.ProjectAccessGuard;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.io.ByteArrayOutputStream;
import java.io.DataOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.mock;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class MediaStreamingAndFaststartTest {

    @Test
    void fileControllerServes200And206RangeAnd304EtagAndCacheHeaders(@TempDir Path tempDir) throws Exception {
        LocalFileStorage storage = new LocalFileStorage(tempDir.toString());
        ProjectAccessGuard guard = mock(ProjectAccessGuard.class);
        doNothing().when(guard).checkProject(10L);

        FileController controller = new FileController(storage, guard);
        MockMvc mockMvc = MockMvcBuilders.standaloneSetup(controller).build();

        // 1) UUID 文件：immutable 1 年缓存 + Range 206（兼容 Safari bytes=0-1）+ 304 ETag
        byte[] payload = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ".getBytes(StandardCharsets.UTF_8);
        String uuidFileRef = storage.put(
                new java.io.ByteArrayInputStream(payload),
                "video/mp4",
                "project",
                "10"
        );
        assertTrue(MediaStreamingHelper.isImmutableUuidFilename(uuidFileRef));

        MvcResult full = mockMvc.perform(get("/api/files/" + uuidFileRef).requestAttr("userId", 1L))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.ACCEPT_RANGES, "bytes"))
                .andExpect(header().longValue(HttpHeaders.CONTENT_LENGTH, payload.length))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "private, max-age=31536000, immutable"))
                .andExpect(header().exists(HttpHeaders.ETAG))
                .andExpect(content().contentType("video/mp4"))
                .andExpect(content().bytes(payload))
                .andReturn();

        String eTag = full.getResponse().getHeader(HttpHeaders.ETAG);
        assertNotNull(eTag);

        // 条件请求 If-None-Match -> 304 Not Modified
        mockMvc.perform(get("/api/files/" + uuidFileRef)
                        .requestAttr("userId", 1L)
                        .header(HttpHeaders.IF_NONE_MATCH, eTag))
                .andExpect(status().isNotModified())
                .andExpect(header().string(HttpHeaders.ETAG, eTag));

        // Safari 首字节探针 Range: bytes=0-1 -> 206 Partial Content，且 Content-Range 不得重复
        MvcResult safariProbe = mockMvc.perform(get("/api/files/" + uuidFileRef)
                        .requestAttr("userId", 1L)
                        .header(HttpHeaders.RANGE, "bytes=0-1"))
                .andExpect(status().isPartialContent())
                .andExpect(header().string(HttpHeaders.ACCEPT_RANGES, "bytes"))
                .andExpect(header().longValue(HttpHeaders.CONTENT_LENGTH, 2))
                .andExpect(content().bytes("01".getBytes(StandardCharsets.UTF_8)))
                .andReturn();

        List<String> contentRanges = safariProbe.getResponse().getHeaders(HttpHeaders.CONTENT_RANGE);
        assertEquals(1, contentRanges.size(), "Content-Range must not be duplicated");
        assertEquals("bytes 0-1/" + payload.length, contentRanges.get(0));

        // 开放式 Range: bytes=10- -> 206 Partial Content
        mockMvc.perform(get("/api/files/" + uuidFileRef)
                        .requestAttr("userId", 1L)
                        .header(HttpHeaders.RANGE, "bytes=10-"))
                .andExpect(status().isPartialContent())
                .andExpect(header().string(HttpHeaders.CONTENT_RANGE, "bytes 10-" + (payload.length - 1) + "/" + payload.length))
                .andExpect(content().bytes("ABCDEFGHIJKLMNOPQRSTUVWXYZ".getBytes(StandardCharsets.UTF_8)));

        // 越界 Range -> 416 Range Not Satisfiable
        mockMvc.perform(get("/api/files/" + uuidFileRef)
                        .requestAttr("userId", 1L)
                        .header(HttpHeaders.RANGE, "bytes=9999-"))
                .andExpect(status().isRequestedRangeNotSatisfiable())
                .andExpect(header().string(HttpHeaders.CONTENT_RANGE, "bytes */" + payload.length));

        // 2) 非 UUID 路径（如历史 library/*）：不得下发 immutable，走保守 3600s + ETag
        Path libFile = tempDir.resolve("library/seed/hero-poster.avif");
        Files.createDirectories(libFile.getParent());
        Files.write(libFile, "avif-data".getBytes(StandardCharsets.UTF_8));

        mockMvc.perform(get("/api/files/library/seed/hero-poster.avif").requestAttr("userId", 1L))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "private, max-age=3600"))
                .andExpect(header().exists(HttpHeaders.ETAG))
                .andExpect(content().contentType("image/avif"));
    }

    @Test
    void guessMediaTypeSupports3dAndAvifAndBlocksInlineSvg() {
        assertEquals(MediaType.parseMediaType("model/gltf-binary"), FileController.guessMediaType("a/b/x.glb"));
        assertEquals(MediaType.parseMediaType("model/gltf+json"), FileController.guessMediaType("a/b/x.gltf"));
        assertEquals(MediaType.parseMediaType("model/obj"), FileController.guessMediaType("a/b/x.obj"));
        assertEquals(MediaType.parseMediaType("image/avif"), FileController.guessMediaType("a/b/x.avif"));
        assertEquals(MediaType.APPLICATION_OCTET_STREAM, FileController.guessMediaType("a/b/evil.svg"));
    }

    @Test
    void mp4FaststartBoxScannerDistinguishesMoovOrder(@TempDir Path tempDir) throws Exception {
        Path fastFile = tempDir.resolve("fast.mp4");
        Files.write(fastFile, buildSyntheticMp4("ftyp", "moov", "mdat"));
        assertFalse(Mp4FaststartRemuxer.isMoovAtEnd(fastFile));

        Path slowFile = tempDir.resolve("slow.mp4");
        Files.write(slowFile, buildSyntheticMp4("ftyp", "mdat", "moov"));
        assertTrue(Mp4FaststartRemuxer.isMoovAtEnd(slowFile));
    }

    private static byte[] buildSyntheticMp4(String... boxes) throws Exception {
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        DataOutputStream dos = new DataOutputStream(baos);
        for (String box : boxes) {
            dos.writeInt(16);
            dos.write(box.getBytes(StandardCharsets.US_ASCII));
            dos.writeLong(0L);
        }
        dos.flush();
        return baos.toByteArray();
    }
}
