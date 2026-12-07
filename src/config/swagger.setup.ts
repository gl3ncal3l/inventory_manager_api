import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ACCESS_TOKEN_COOKIE } from '../shared/guards/auth.guard.js';

export function setupSwagger(app: INestApplication, swaggerPath = 'docs'): void {
  const documentConfig = new DocumentBuilder()
    .setTitle('Inventory Manager API')
    .setDescription(
      'API multi-compañía de control de inventario (QR), sucursales, compras, transferencias, ventas y artículos usados a cuenta (Guatemala).',
    )
    .setVersion('1.0.0')
    .addBearerAuth()
    .addCookieAuth(ACCESS_TOKEN_COOKIE)
    .build();

  const document = SwaggerModule.createDocument(app, documentConfig);
  SwaggerModule.setup(swaggerPath, app, document, {
    swaggerOptions: {
      persistAuthorization: true,
    },
  });
}
