import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'

const prisma = new PrismaClient()

async function main() {
  const hashed = await bcrypt.hash('Demo1234', 12)

  const user = await prisma.user.upsert({
    where: { email: 'demo@bieltcrm.ru' },
    update: {},
    create: {
      fullName: 'Демо Риэлтор',
      email: 'demo@bieltcrm.ru',
      companyName: 'АН Надёжность',
      password: hashed,
    },
  })

  const clients = [
    { fullName: 'Александр Петров', phone: '+7 (916) 123-4567', email: 'petrov@mail.ru', status: 'Hot', budget: 12_500_000, notes: 'Ищет 3-комн. в Москве, срочно' },
    { fullName: 'Мария Сидорова', phone: '+7 (926) 234-5678', email: 'sidorova@gmail.com', status: 'Warm', budget: 7_800_000, notes: 'Рассматривает новостройки' },
    { fullName: 'Иван Козлов', phone: '+7 (903) 345-6789', email: 'kozlov@yandex.ru', status: 'Cold', budget: 5_000_000 },
    { fullName: 'Наталья Волкова', phone: '+7 (985) 456-7890', email: 'volkova@mail.ru', status: 'Closed', budget: 18_000_000, notes: 'Куплена квартира на Арбате' },
    { fullName: 'Дмитрий Новиков', phone: '+7 (917) 567-8901', email: 'novikov@gmail.com', status: 'Hot', budget: 9_200_000 },
    { fullName: 'Елена Морозова', phone: '+7 (925) 678-9012', email: 'morozova@mail.ru', status: 'Warm', budget: 6_500_000, notes: 'Интересует аренда с выкупом' },
    { fullName: 'Сергей Лебедев', phone: '+7 (906) 789-0123', email: 'lebedev@yandex.ru', status: 'Closed', budget: 22_000_000 },
    { fullName: 'Анна Семёнова', phone: '+7 (977) 890-1234', email: 'semenova@gmail.com', status: 'Warm', budget: 8_100_000 },
    { fullName: 'Михаил Фёдоров', phone: '+7 (916) 901-2345', email: 'fedorov@mail.ru', status: 'Cold', budget: 4_500_000, notes: 'Пока не готов, рассматривает' },
    { fullName: 'Ольга Степанова', phone: '+7 (926) 012-3456', email: 'stepanova@gmail.com', status: 'Hot', budget: 14_000_000 },
  ]

  for (const c of clients) {
    await prisma.client.create({ data: { ...c, userId: user.id } })
  }

  console.log(`✓ Создан пользователь: demo@bieltcrm.ru / Demo1234`)
  console.log(`✓ Добавлено ${clients.length} клиентов`)
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect())
