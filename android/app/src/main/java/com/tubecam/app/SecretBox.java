package com.tubecam.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.util.Log;

import java.nio.BufferUnderflowException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;

import javax.crypto.BadPaddingException;
import javax.crypto.Cipher;
import javax.crypto.IllegalBlockSizeException;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Secrets such as API keys, encrypted with AES-GCM under a key that never
 * leaves the Android Keystore. Only the encrypted form is written to storage.
 */
class SecretBox {
    private static final String TAG = "SecretBox";
    private static final String STORE = "AndroidKeyStore";
    private static final String ALIAS = "tubecam.secrets";
    private static final int IV_BYTES = 12;

    private final SharedPreferences prefs;

    SecretBox(Context context) {
        prefs = context.getSharedPreferences("tubecam.secrets", Context.MODE_PRIVATE);
    }

    String read(String name) {
        String stored = prefs.getString(name, null);
        if (stored == null) return "";
        try {
            byte[] decoded = Base64.decode(stored, Base64.NO_WRAP);
            if (decoded.length <= IV_BYTES) throw new IllegalArgumentException("Truncated secret");
            ByteBuffer data = ByteBuffer.wrap(decoded);
            byte[] iv = new byte[IV_BYTES];
            data.get(iv);
            byte[] sealed = new byte[data.remaining()];
            data.get(sealed);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, iv));
            return new String(cipher.doFinal(sealed), StandardCharsets.UTF_8);
        } catch (BadPaddingException | IllegalBlockSizeException
                 | IllegalArgumentException | BufferUnderflowException | KeyPermanentlyInvalidatedException e) {
            Log.w(TAG, "A stored secret could not be decrypted and was removed", e);
            prefs.edit().remove(name).apply();
            return "";
        } catch (Exception e) {
            // Preserve the encrypted value on transient Keystore failures.
            Log.w(TAG, "A stored secret could not be read temporarily", e);
            return "";
        }
    }

    void write(String name, String value) {
        if (value == null || value.isEmpty()) {
            prefs.edit().remove(name).apply();
            return;
        }
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key());
            byte[] iv = cipher.getIV();
            byte[] sealed = cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
            byte[] out = ByteBuffer.allocate(iv.length + sealed.length).put(iv).put(sealed).array();
            prefs.edit().putString(name, Base64.encodeToString(out, Base64.NO_WRAP)).apply();
        } catch (Exception e) {
            Log.e(TAG, "Could not store a secret", e);
        }
    }

    private static SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance(STORE);
        store.load(null);
        if (store.containsAlias(ALIAS)) return ((KeyStore.SecretKeyEntry) store.getEntry(ALIAS, null)).getSecretKey();
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE);
        generator.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build());
        return generator.generateKey();
    }
}
