import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { LocationsService } from './locations.service.js';

@ApiTags('Locations')
@ApiBearerAuth()
@Controller('locations')
export class LocationsController {
  constructor(private readonly locationsService: LocationsService) {}

  @ApiOperation({ summary: 'Listar los 22 departamentos de Guatemala' })
  @Get('departments')
  listDepartments() {
    return this.locationsService.listDepartments();
  }

  @ApiOperation({ summary: 'Listar municipios de un departamento' })
  @Get('departments/:departmentId/municipalities')
  listMunicipalities(@Param('departmentId', ParseIntPipe) departmentId: number) {
    return this.locationsService.listMunicipalitiesByDepartment(departmentId);
  }
}
