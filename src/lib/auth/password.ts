import "server-only";
import bcrypt from "bcryptjs";

export const MIN_PASSWORD_LENGTH = 8;

export function hashPassword(password: string) {
  return bcrypt.hash(password, 12);
}

export function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

// Хеш случайного пароля той же стоимости, что у настоящих: им проверяется вход на номер, которого
// нет. Иначе ответ «нет такого номера» приходил в десятки раз быстрее, чем «неверный пароль», и по
// времени ответа можно было перебрать, какие телефоны зарегистрированы.
const DUMMY_HASH = bcrypt.hash(crypto.getRandomValues(new Uint8Array(16)).join(","), 12);

// Проверка пароля при входе: занимает одинаковое время, есть пользователь или нет
export async function verifyLoginPassword(password: string, user: { passwordHash: string } | null) {
  if (!user) {
    await bcrypt.compare(password, await DUMMY_HASH);
    return false;
  }
  return bcrypt.compare(password, user.passwordHash);
}

// Временный пароль для сотрудников, которых добавляет администратор.
export function generateTempPassword() {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}
