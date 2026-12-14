using System;
using System.IO;
using System.Net.WebSockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace Ripp.Social
{
    internal sealed class SocketMessage
    {
        public string Text { get; private set; }
        public bool IsClose { get; private set; }
        public int? CloseCode { get; private set; }
        public string CloseReason { get; private set; }

        public static SocketMessage TextFrame(string text) => new SocketMessage { Text = text };

        public static SocketMessage Closed(int? code, string reason) => new SocketMessage
        {
            IsClose = true,
            CloseCode = code,
            CloseReason = reason
        };
    }

    internal interface IRealtimeTransport : IDisposable
    {
        bool IsOpen { get; }
        Task ConnectAsync(Uri endpoint, CancellationToken cancellationToken);
        Task SendTextAsync(string text, CancellationToken cancellationToken);
        Task<SocketMessage> ReceiveAsync(CancellationToken cancellationToken);
        Task CloseAsync(string reason, CancellationToken cancellationToken);
    }

    internal sealed class ClientWebSocketTransport : IRealtimeTransport
    {
        private const int MaxMessageBytes = 16 * 1024;
        private readonly ClientWebSocket socket = new ClientWebSocket();
        private readonly SemaphoreSlim sendLock = new SemaphoreSlim(1, 1);

        public ClientWebSocketTransport()
        {
            socket.Options.KeepAliveInterval = TimeSpan.FromSeconds(20);
        }

        public bool IsOpen => socket.State == WebSocketState.Open;

        public Task ConnectAsync(Uri endpoint, CancellationToken cancellationToken)
        {
            return socket.ConnectAsync(endpoint, cancellationToken);
        }

        public async Task SendTextAsync(string text, CancellationToken cancellationToken)
        {
            if (!IsOpen)
            {
                throw new WebSocketException("The realtime connection is not open.");
            }

            byte[] bytes = Encoding.UTF8.GetBytes(text ?? string.Empty);
            await sendLock.WaitAsync(cancellationToken);
            try
            {
                await socket.SendAsync(
                    new ArraySegment<byte>(bytes),
                    WebSocketMessageType.Text,
                    true,
                    cancellationToken);
            }
            finally
            {
                sendLock.Release();
            }
        }

        public async Task<SocketMessage> ReceiveAsync(CancellationToken cancellationToken)
        {
            byte[] buffer = new byte[4096];
            using (var stream = new MemoryStream())
            {
                while (true)
                {
                    WebSocketReceiveResult result = await socket.ReceiveAsync(
                        new ArraySegment<byte>(buffer),
                        cancellationToken);

                    if (result.MessageType == WebSocketMessageType.Close)
                    {
                        return SocketMessage.Closed(
                            result.CloseStatus.HasValue ? (int)result.CloseStatus.Value : (int?)null,
                            result.CloseStatusDescription);
                    }

                    if (result.MessageType != WebSocketMessageType.Text)
                    {
                        continue;
                    }

                    stream.Write(buffer, 0, result.Count);
                    if (stream.Length > MaxMessageBytes)
                    {
                        throw new InvalidDataException("Realtime message exceeded 16 kB.");
                    }

                    if (result.EndOfMessage)
                    {
                        return SocketMessage.TextFrame(Encoding.UTF8.GetString(stream.ToArray()));
                    }
                }
            }
        }

        public async Task CloseAsync(string reason, CancellationToken cancellationToken)
        {
            if (socket.State != WebSocketState.Open && socket.State != WebSocketState.CloseReceived)
            {
                return;
            }

            await socket.CloseAsync(WebSocketCloseStatus.NormalClosure, reason, cancellationToken);
        }

        public void Dispose()
        {
            socket.Dispose();
            sendLock.Dispose();
        }
    }
}
