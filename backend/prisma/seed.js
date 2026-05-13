require('dotenv').config()
const path = require('path')
const { PrismaClient } = require('@prisma/client')
const { PrismaLibSql } = require('@prisma/adapter-libsql')
const bcrypt = require('bcryptjs')

const dbFile = path.resolve(__dirname, '../dev.db')
const adapter = new PrismaLibSql({ url: `file:${dbFile}` })
const prisma = new PrismaClient({ adapter })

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

  // Clear existing clients for this user
  await prisma.client.deleteMany({ where: { userId: user.id } })

  const clients = [
    { fullName: 'Александр Петров', phone: '+7 (916) 123-4567', email: 'petrov@mail.ru', status: 'Hot', budget: 12500000, notes: 'Ищет 3-комн. в Москве, срочно' },
    { fullName: 'Мария Сидорова', phone: '+7 (926) 234-5678', email: 'sidorova@gmail.com', status: 'Warm', budget: 7800000, notes: 'Рассматривает новостройки' },
    { fullName: 'Иван Козлов', phone: '+7 (903) 345-6789', email: 'kozlov@yandex.ru', status: 'Cold', budget: 5000000 },
    { fullName: 'Наталья Волкова', phone: '+7 (985) 456-7890', email: 'volkova@mail.ru', status: 'Closed', budget: 18000000, notes: 'Куплена квартира на Арбате' },
    { fullName: 'Дмитрий Новиков', phone: '+7 (917) 567-8901', email: 'novikov@gmail.com', status: 'Hot', budget: 9200000 },
    { fullName: 'Елена Морозова', phone: '+7 (925) 678-9012', email: 'morozova@mail.ru', status: 'Warm', budget: 6500000, notes: 'Интересует аренда с выкупом' },
    { fullName: 'Сергей Лебедев', phone: '+7 (906) 789-0123', email: 'lebedev@yandex.ru', status: 'Closed', budget: 22000000 },
    { fullName: 'Анна Семёнова', phone: '+7 (977) 890-1234', email: 'semenova@gmail.com', status: 'Warm', budget: 8100000 },
    { fullName: 'Михаил Фёдоров', phone: '+7 (916) 901-2345', email: 'fedorov@mail.ru', status: 'Cold', budget: 4500000, notes: 'Пока не готов, рассматривает' },
    { fullName: 'Ольга Степанова', phone: '+7 (926) 012-3456', email: 'stepanova@gmail.com', status: 'Hot', budget: 14000000 },
  ]

  for (const c of clients) {
    await prisma.client.create({ data: { ...c, userId: user.id } })
  }

  console.log('✓ Тестовый аккаунт: demo@bieltcrm.ru / Demo1234')
  console.log(`✓ Добавлено ${clients.length} клиентов`)
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect())
