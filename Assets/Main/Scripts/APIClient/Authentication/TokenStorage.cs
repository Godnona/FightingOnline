using System;
using System.Runtime.InteropServices;
using UnityEngine;

namespace Ripp.ApiClient.Authentication
{
    public interface ITokenStorage
    {
        AuthSession Current { get; }
        void Save(AuthSession session);
        void Clear();
    }

    /// Development-safe default: tokens disappear when the process exits.
    /// Replace this with Keychain/Keystore-backed storage for production builds.
    public sealed class InMemoryTokenStorage : ITokenStorage
    {
        private readonly object syncRoot = new object();
        private AuthSession current;

        public AuthSession Current
        {
            get
            {
                lock (syncRoot)
                {
                    return current == null ? null : current.Copy();
                }
            }
        }

        public void Save(AuthSession session)
        {
            if (session == null)
            {
                throw new ArgumentNullException(nameof(session));
            }

            if (string.IsNullOrWhiteSpace(session.accessToken) || string.IsNullOrWhiteSpace(session.refreshToken))
            {
                throw new ArgumentException("Both access and refresh tokens are required.", nameof(session));
            }

            lock (syncRoot)
            {
                current = session.Copy();
            }
        }

        public void Clear()
        {
            lock (syncRoot)
            {
                current = null;
            }
        }
    }

    /// <summary>
    /// Persists the current session in Android Keystore or iOS Keychain.
    /// Unsupported platforms intentionally fall back to process memory so tokens
    /// are never written to PlayerPrefs or to an unencrypted file.
    /// </summary>
    public sealed class SecureTokenStorage : ITokenStorage
    {
        private const string SessionKey = "ripp.auth.session.v1";

        private readonly object syncRoot = new object();
        private readonly ISecureValueStore valueStore;
        private AuthSession current;

        public SecureTokenStorage()
            : this(SecureValueStoreFactory.Create())
        {
        }

        internal SecureTokenStorage(ISecureValueStore valueStore)
        {
            this.valueStore = valueStore ?? throw new ArgumentNullException(nameof(valueStore));
            current = LoadPersistedSession();
        }

        public AuthSession Current
        {
            get
            {
                lock (syncRoot)
                {
                    return current == null ? null : current.Copy();
                }
            }
        }

        public void Save(AuthSession session)
        {
            Validate(session);
            AuthSession copy = session.Copy();

            lock (syncRoot)
            {
                current = copy;
                TrySave(JsonUtility.ToJson(copy));
            }
        }

        public void Clear()
        {
            lock (syncRoot)
            {
                current = null;
                TryDelete();
            }
        }

        private AuthSession LoadPersistedSession()
        {
            try
            {
                string json = valueStore.Load(SessionKey);
                if (string.IsNullOrWhiteSpace(json))
                {
                    return null;
                }

                AuthSession session = JsonUtility.FromJson<AuthSession>(json);
                Validate(session);
                return session.Copy();
            }
            catch (Exception exception)
            {
                Debug.LogWarning($"Saved login session could not be loaded and will be removed: {exception.Message}");
                TryDelete();
                return null;
            }
        }

        private void TrySave(string value)
        {
            try
            {
                valueStore.Save(SessionKey, value);
            }
            catch (Exception exception)
            {
                // Keep the in-memory session usable even if native secure storage is unavailable.
                Debug.LogWarning($"Login session is available for this run but could not be persisted: {exception.Message}");
            }
        }

        private void TryDelete()
        {
            try
            {
                valueStore.Delete(SessionKey);
            }
            catch (Exception exception)
            {
                Debug.LogWarning($"Saved login session could not be removed: {exception.Message}");
            }
        }

        private static void Validate(AuthSession session)
        {
            if (session == null)
            {
                throw new ArgumentNullException(nameof(session));
            }

            if (string.IsNullOrWhiteSpace(session.accessToken) ||
                string.IsNullOrWhiteSpace(session.refreshToken))
            {
                throw new ArgumentException("Both access and refresh tokens are required.", nameof(session));
            }
        }
    }

    internal interface ISecureValueStore
    {
        string Load(string key);
        void Save(string key, string value);
        void Delete(string key);
    }

    internal static class SecureValueStoreFactory
    {
        public static ISecureValueStore Create()
        {
#if UNITY_ANDROID && !UNITY_EDITOR
            return new AndroidKeystoreValueStore();
#elif UNITY_IOS && !UNITY_EDITOR
            return new IosKeychainValueStore();
#else
            return new MemoryValueStore();
#endif
        }
    }

    internal sealed class MemoryValueStore : ISecureValueStore
    {
        private string value;

        public string Load(string key)
        {
            return value;
        }

        public void Save(string key, string newValue)
        {
            value = newValue;
        }

        public void Delete(string key)
        {
            value = null;
        }
    }

#if UNITY_ANDROID && !UNITY_EDITOR
    internal sealed class AndroidKeystoreValueStore : ISecureValueStore
    {
        private const string JavaClassName = "com.ripp.auth.RippSecureTokenStore";

        public string Load(string key)
        {
            using (AndroidJavaClass bridge = new AndroidJavaClass(JavaClassName))
            using (AndroidJavaObject activity = CurrentActivity())
            {
                return bridge.CallStatic<string>("load", activity, key);
            }
        }

        public void Save(string key, string value)
        {
            using (AndroidJavaClass bridge = new AndroidJavaClass(JavaClassName))
            using (AndroidJavaObject activity = CurrentActivity())
            {
                bridge.CallStatic("save", activity, key, value);
            }
        }

        public void Delete(string key)
        {
            using (AndroidJavaClass bridge = new AndroidJavaClass(JavaClassName))
            using (AndroidJavaObject activity = CurrentActivity())
            {
                bridge.CallStatic("delete", activity, key);
            }
        }

        private static AndroidJavaObject CurrentActivity()
        {
            using (AndroidJavaClass unityPlayer = new AndroidJavaClass("com.unity3d.player.UnityPlayer"))
            {
                return unityPlayer.GetStatic<AndroidJavaObject>("currentActivity");
            }
        }
    }
#endif

#if UNITY_IOS && !UNITY_EDITOR
    internal sealed class IosKeychainValueStore : ISecureValueStore
    {
        public string Load(string key)
        {
            IntPtr value = RippSecureTokenStoreLoad(key);
            if (value == IntPtr.Zero)
            {
                return null;
            }

            try
            {
                return Marshal.PtrToStringAnsi(value);
            }
            finally
            {
                RippSecureTokenStoreFree(value);
            }
        }

        public void Save(string key, string value)
        {
            if (RippSecureTokenStoreSave(key, value) == 0)
            {
                throw new InvalidOperationException("iOS Keychain rejected the session value.");
            }
        }

        public void Delete(string key)
        {
            RippSecureTokenStoreDelete(key);
        }

        [DllImport("__Internal")]
        private static extern IntPtr RippSecureTokenStoreLoad(string key);

        [DllImport("__Internal")]
        private static extern int RippSecureTokenStoreSave(string key, string value);

        [DllImport("__Internal")]
        private static extern void RippSecureTokenStoreDelete(string key);

        [DllImport("__Internal")]
        private static extern void RippSecureTokenStoreFree(IntPtr value);
    }
#endif
}
