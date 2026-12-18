import 'reflect-metadata';
import { validate } from 'class-validator';
import { CreateCompraInsumoDto, CreateCompraInsumoItemDto } from './create-compra-insumo.dto';

function item(costoUnitario: number): CreateCompraInsumoItemDto {
  const dto = new CreateCompraInsumoItemDto();
  dto.insumoId = '11111111-1111-4111-8111-111111111111';
  dto.cantidad = 3;
  dto.costoUnitario = costoUnitario;
  return dto;
}

describe('CreateCompraInsumoItemDto costo unitario', () => {
  it('acepta un costo con 5 decimales (12.34567)', async () => {
    const errors = await validate(item(12.34567));
    expect(errors).toHaveLength(0);
  });

  it('rechaza un costo con más de 5 decimales', async () => {
    const errors = await validate(item(12.345678));
    expect(errors.some((error) => error.property === 'costoUnitario')).toBe(true);
  });
});

describe('CreateCompraInsumoDto total del documento', () => {
  function dto(totalDocumento: number): CreateCompraInsumoDto {
    const body = new CreateCompraInsumoDto();
    body.totalDocumento = totalDocumento;
    body.items = [item(10)];
    return body;
  }

  it('exige el total del documento con hasta 2 decimales', async () => {
    const ok = await validate(dto(230.01));
    expect(ok.some((error) => error.property === 'totalDocumento')).toBe(false);

    const cents = await validate(dto(230.015));
    expect(cents.some((error) => error.property === 'totalDocumento')).toBe(true);

    const negative = await validate(dto(-1));
    expect(negative.some((error) => error.property === 'totalDocumento')).toBe(true);
  });
});
