import { faker } from '@faker-js/faker';

export class RandomDataUtil {
  static getFirstName(): string {
    return faker.person.firstName();
  }

  static getLastName(): string {
    return faker.person.lastName();
  }

  static getFullName(): string {
    return faker.person.fullName();
  }

  static getEmail(): string {
    return faker.internet.email();
  }

  static getIban(): string {
    return faker.finance.iban();
  }

  static getBic(): string {
    return faker.finance.bic();
  }

  static getTransferAmount(min = 10, max = 500): string {
    return faker.finance.amount({ min, max, dec: 2 });
  }
}
