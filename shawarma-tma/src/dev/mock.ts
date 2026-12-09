import { devMock } from '../telegram';

type MockRole = 'client' | 'admin';

const users: Record<MockRole, { id: number; first_name: string; username: string }> = {
  client: {
    id: 111111,
    first_name: 'Тестовый клиент',
    username: 'mock_client',
  },
  admin: {
    id: 999999,
    first_name: 'Тестовый оператор',
    username: 'mock_admin',
  },
};

export function setupMock() {
  const params = new URLSearchParams(window.location.search);
  const requestedRole = params.get('mock');

  if (requestedRole === 'off') {
    sessionStorage.removeItem('mockRole');
    devMock.user = null;
    console.info('[mock] выключен');
    return;
  }

  const savedRole = sessionStorage.getItem('mockRole');
  const role =
    requestedRole === 'client' || requestedRole === 'admin'
      ? requestedRole
      : savedRole;

  if (role !== 'client' && role !== 'admin') {
    devMock.user = null;
    console.info('[mock] выключен. Добавь ?mock=client или ?mock=admin');
    return;
  }

  sessionStorage.setItem('mockRole', role);
  devMock.user = users[role];

  console.info(`[mock] включён режим ${role}`, devMock.user);
}