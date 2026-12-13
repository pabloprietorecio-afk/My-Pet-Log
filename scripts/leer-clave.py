"""Entrada oculta desde Cloud Shell. Solo la salida capturada por Bash contiene la clave."""
import os
import re
import select
import sys
import termios


def normalize(raw):
    cleaned = re.sub(r'\x1b\[20[01]~', '', raw)
    cleaned = re.sub(r'[\s\u200b-\u200f\u2060\ufeff]', '', cleaned)
    if len(cleaned) >= 2 and (cleaned[0], cleaned[-1]) in [
        ('"', '"'), ("'", "'"), ('“', '”'), ('‘', '’'), ('`', '`')
    ]:
        cleaned = cleaned[1:-1]
    return cleaned


def read_hidden(fd):
    previous = termios.tcgetattr(fd)
    hidden = termios.tcgetattr(fd)
    hidden[3] &= ~(termios.ECHO | termios.ECHONL)
    try:
        termios.tcsetattr(fd, termios.TCSANOW, hidden)
        print('Pega la clave completa de Mimuko y pulsa Intro. Entrada oculta. Ctrl+C cancela: ',
              end='', file=sys.stderr, flush=True)
        data = os.read(fd, 4096)
        if not data:
            raise EOFError
        # A pasted block may contain several lines. Wait for the final Enter
        # even if the last line of the block has no line terminator.
        partial = termios.tcgetattr(fd)
        partial[3] &= ~termios.ICANON
        partial[6][termios.VMIN] = 1
        partial[6][termios.VTIME] = 0
        termios.tcsetattr(fd, termios.TCSANOW, partial)
        while select.select([fd], [], [], 0.45 if data.endswith(b'\n') else None)[0]:
            block = os.read(fd, 4096)
            if not block:
                raise EOFError
            data += block
            if len(data) > 16384:
                return ''
        return normalize(data.decode('utf-8', errors='replace'))
    finally:
        termios.tcsetattr(fd, termios.TCSAFLUSH, previous)
        print(file=sys.stderr)


def main():
    if sys.stdout.isatty():
        sys.exit('Utiliza el script activar-pasaporte.sh.')
    with open('/dev/tty', 'rb', buffering=0) as tty:
        while True:
            key = read_hidden(tty.fileno())
            if not key:
                reason = 'No se recibió la clave.'
            elif 'activar-pasaporte.sh' in key or key.startswith('git'):
                reason = 'Se pegó el comando. Elige la entrada anterior del portapapeles.'
            elif '...' in key or '…' in key or '***' in key:
                reason = 'Copia enmascarada. Usa la clave original guardada al crearla.'
            elif not key.startswith('sk-ant-'):
                reason = 'El texto no empieza por sk-ant-.'
            elif key.count('sk-ant-') != 1:
                reason = 'Se recibieron varias claves. Pega solo una.'
            elif len(key) < 30 or len(key) > 512:
                reason = f'Se recibieron {len(key)} caracteres útiles. Comprueba que has copiado la clave entera.'
            elif not re.fullmatch(r'sk-ant-[A-Za-z0-9._~+/=-]+', key):
                reason = 'Hay símbolos ajenos a la clave. Copia únicamente la clave original.'
            else:
                print('Comprobando la clave con Claude…', file=sys.stderr)
                sys.stdout.write(key)
                return
            print(reason + ' No se ha enviado nada.', file=sys.stderr)


if __name__ == '__main__':
    try:
        main()
    except (KeyboardInterrupt, EOFError):
        sys.exit(130)
